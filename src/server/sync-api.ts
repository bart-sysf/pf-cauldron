import type { ObjectStore } from './object-store';
import { idPattern, objectKey, readTokenFor, tokenPattern } from '../sync/tokens';

const maxBytes = 262_144;
const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
}
const failure = (status: number, error: string) => json(status, { error });

interface Stored { revision: number; updatedAt: string; record: unknown }

function parseStored(body: string): Stored {
  const stored = JSON.parse(body) as Stored;
  if (!Number.isSafeInteger(stored.revision)) throw new Error('corrupt object');
  return stored;
}

function bearer(request: Request): string | null {
  const match = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '');
  return match && tokenPattern.test(match[1]) ? match[1] : null;
}

function conflict(stored: Stored): Response {
  return json(409, { error: 'conflict', revision: stored.revision, updatedAt: stored.updatedAt, record: stored.record });
}

export async function handleSync(request: Request, id: string, store: ObjectStore | null, now: () => Date): Promise<Response> {
  if (!['GET', 'PUT', 'DELETE'].includes(request.method)) return failure(405, 'method-not-allowed');
  if (!idPattern.test(id)) return failure(400, 'bad-request');
  const secret = bearer(request);
  if (!secret) return failure(400, 'bad-request');
  if (!store) return failure(503, 'not-configured');
  try {
    const key = objectKey(id, await readTokenFor(secret));
    if (request.method === 'DELETE') {
      await store.delete(key);
      return json(204);
    }
    if (request.method === 'GET') {
      const found = await store.get(key);
      if (!found) return failure(404, 'not-found');
      const { revision, updatedAt, record } = parseStored(found.body);
      return json(200, { revision, updatedAt, record });
    }
    return await put(request, id, key, store, now);
  } catch {
    return failure(502, 'storage');
  }
}

async function put(request: Request, id: string, key: string, store: ObjectStore, now: () => Date): Promise<Response> {
  const declared = Number(request.headers.get('Content-Length'));
  if (declared > maxBytes) return failure(413, 'too-large');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) return failure(413, 'too-large');
  let body: { baseRevision?: unknown; record?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return failure(400, 'bad-request');
  }
  const { baseRevision, record } = body ?? {};
  if (typeof baseRevision !== 'number' || !Number.isSafeInteger(baseRevision) || baseRevision < 0) return failure(400, 'bad-request');
  if (typeof record !== 'object' || record === null || Array.isArray(record) || (record as { id?: unknown }).id !== id) return failure(400, 'bad-request');

  const existing = await store.get(key);
  if (!existing && baseRevision > 0) return failure(404, 'not-found');
  const current = existing ? parseStored(existing.body) : null;
  if (current && current.revision !== baseRevision) return conflict(current);

  const updatedAt = now().toISOString();
  const revision = baseRevision + 1;
  const next = JSON.stringify({ format: 'cauldron-sync', formatVersion: 1, characterId: id, revision, updatedAt, record });
  const result = await store.put(key, next, existing ? { ifMatch: existing.etag } : { ifNoneMatch: '*' });
  if (result.ok) return json(existing ? 200 : 201, { revision, updatedAt });
  const latest = await store.get(key);
  return latest ? conflict(parseStored(latest.body)) : failure(502, 'storage');
}

export async function handleShare(id: string, token: string, store: ObjectStore | null): Promise<Response> {
  if (!idPattern.test(id) || !tokenPattern.test(token)) return failure(400, 'bad-request');
  if (!store) return failure(503, 'not-configured');
  try {
    const found = await store.get(objectKey(id, token));
    if (!found) return failure(404, 'not-found');
    const { revision, updatedAt, record } = parseStored(found.body);
    return json(200, { revision, updatedAt, record });
  } catch {
    return failure(502, 'storage');
  }
}
