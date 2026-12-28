export type SyncResponse =
  | { kind: 'ok'; status: number; body: any }
  | { kind: 'http'; status: number; body: any }
  | { kind: 'offline' };

export const busyMessage = 'Too many requests from this network. Try again in a few minutes.';

export function createSyncClient(fetchImpl: typeof fetch = (...args) => fetch(...args)) {
  async function send(url: string, init: RequestInit): Promise<SyncResponse> {
    let response: Response;
    try {
      response = await fetchImpl(url, { ...init, cache: 'no-store' });
    } catch {
      return { kind: 'offline' };
    }
    let body: unknown = null;
    try { body = response.status === 204 ? null : await response.json(); } catch { body = null; }
    return { kind: response.ok ? 'ok' : 'http', status: response.status, body };
  }
  const auth = (secret: string) => ({ Authorization: `Bearer ${secret}` });
  return {
    get: (id: string, secret: string) => send(`/api/sync/${id}`, { method: 'GET', headers: auth(secret) }),
    put: (id: string, secret: string, baseRevision: number, record: unknown) => send(`/api/sync/${id}`, {
      method: 'PUT',
      headers: { ...auth(secret), 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseRevision, record }),
    }),
    remove: (id: string, secret: string) => send(`/api/sync/${id}`, { method: 'DELETE', headers: auth(secret) }),
    share: (id: string, token: string) => send(`/api/share/${id}/${token}`, { method: 'GET' }),
  };
}

export type SyncClient = ReturnType<typeof createSyncClient>;
