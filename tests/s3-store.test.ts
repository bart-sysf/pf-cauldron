import { describe, expect, it } from 'vitest';
import { createS3Store } from '../src/server/s3-store';

type Command = { constructor: { name: string }; input: Record<string, unknown> };

function fake(handler: (command: Command) => unknown) {
  const calls: Command[] = [];
  const client = { send: async (command: Command) => { calls.push(command); return handler(command); } };
  return { calls, store: createS3Store({ client: client as never, bucket: 'bucket' }) };
}

const failure = (status: number, name = 'Error') => Object.assign(new Error(name), { name, $metadata: { httpStatusCode: status } });

describe('s3 store', () => {
  it('reads body and etag', async () => {
    const { store, calls } = fake(() => ({ ETag: '"a"', Body: { transformToString: async () => 'hello' } }));
    expect(await store.get('k')).toEqual({ body: 'hello', etag: '"a"' });
    expect(calls[0].input).toMatchObject({ Bucket: 'bucket', Key: 'k' });
  });

  it('maps a missing key to null', async () => {
    expect(await fake(() => { throw failure(404, 'NoSuchKey'); }).store.get('k')).toBeNull();
    expect(await fake(() => { throw failure(404); }).store.get('k')).toBeNull();
  });

  it('rethrows other read errors', async () => {
    await expect(fake(() => { throw failure(500); }).store.get('k')).rejects.toThrow();
  });

  it('passes IfNoneMatch and IfMatch through', async () => {
    const { store, calls } = fake(() => ({ ETag: '"b"' }));
    expect(await store.put('k', '{}', { ifNoneMatch: '*' })).toEqual({ ok: true, etag: '"b"' });
    await store.put('k', '{}', { ifMatch: '"a"' });
    expect(calls[0].input).toMatchObject({ Bucket: 'bucket', Key: 'k', Body: '{}', ContentType: 'application/json', IfNoneMatch: '*' });
    expect(calls[0].input).not.toHaveProperty('IfMatch');
    expect(calls[1].input).toMatchObject({ IfMatch: '"a"' });
    expect(calls[1].input).not.toHaveProperty('IfNoneMatch');
  });

  it('maps 412 and 409 to a precondition failure', async () => {
    for (const status of [412, 409]) {
      const { store } = fake(() => { throw failure(status); });
      expect(await store.put('k', '{}', { ifNoneMatch: '*' })).toEqual({ ok: false, reason: 'precondition' });
    }
    await expect(fake(() => { throw failure(500); }).store.put('k', '{}', { ifNoneMatch: '*' })).rejects.toThrow();
  });

  it('deletes', async () => {
    const { store, calls } = fake(() => ({}));
    await store.delete('k');
    expect(calls[0].constructor.name).toBe('DeleteObjectCommand');
  });
});
