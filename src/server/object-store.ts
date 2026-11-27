export interface StoredObject { body: string; etag: string }
export type PutCondition = { ifNoneMatch: '*' } | { ifMatch: string };
export type PutResult = { ok: true; etag: string } | { ok: false; reason: 'precondition' };
export interface ObjectStore {
  get(key: string): Promise<StoredObject | null>;
  put(key: string, body: string, condition: PutCondition): Promise<PutResult>;
  delete(key: string): Promise<void>;
}

/** In-memory store for dev and tests. The etag is an increasing counter. */
export function createMemoryStore(): ObjectStore {
  const objects = new Map<string, StoredObject>();
  let counter = 0;
  return {
    async get(key) {
      return objects.get(key) ?? null;
    },
    async put(key, body, condition) {
      const current = objects.get(key);
      if ('ifNoneMatch' in condition ? current !== undefined : current?.etag !== condition.ifMatch) {
        return { ok: false, reason: 'precondition' };
      }
      const etag = `"${++counter}"`;
      objects.set(key, { body, etag });
      return { ok: true, etag };
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}
