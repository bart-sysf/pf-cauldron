import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('__APP_VERSION__', 'test');
});

afterEach(() => vi.unstubAllGlobals());

it('shares a pending catalog request and retries after a failure', async () => {
  const request = vi.fn()
    .mockRejectedValueOnce(new Error('Offline'))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ manifests: [] }) });
  vi.stubGlobal('fetch', request);
  const { baseCatalog, loadBaseCatalog } = await import('../src/catalog/client-catalog');

  expect(baseCatalog).toThrow('The rules catalog has not loaded yet.');
  const first = loadBaseCatalog();
  expect(loadBaseCatalog()).toBe(first);
  await expect(first).rejects.toThrow('Offline');
  await expect(loadBaseCatalog()).resolves.toEqual({ manifests: [] });
  expect(baseCatalog().manifests).toEqual([]);
  expect(await loadBaseCatalog()).toBe(baseCatalog());
  expect(request.mock.calls).toEqual([['/data/test/catalog.json'], ['/data/test/catalog.json']]);
});

it('reports the HTTP status when the catalog request fails', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
  const { loadBaseCatalog } = await import('../src/catalog/client-catalog');

  await expect(loadBaseCatalog()).rejects.toThrow('The rules request failed (503).');
});
