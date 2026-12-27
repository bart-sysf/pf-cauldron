import type { APIRoute } from 'astro';
import { clientKey, creations, requests } from '../../../server/rate-limit';
import { handleSync, tooMany } from '../../../server/sync-api';
import { syncStore } from '../../../server/sync-config';

export const prerender = false;

const handle: APIRoute = ({ params, request, clientAddress }) => {
  const client = clientKey(request.headers.get('x-forwarded-for'), clientAddress);
  return tooMany(requests.take(client)) ?? handleSync(request, params.id!, syncStore(), () => new Date(), () => creations.take(client));
};

export const GET = handle;
export const PUT = handle;
export const DELETE = handle;
export const ALL = handle;
