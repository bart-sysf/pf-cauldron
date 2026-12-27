import type { APIRoute } from 'astro';
import { clientKey, requests } from '../../../../server/rate-limit';
import { handleShare, tooMany } from '../../../../server/sync-api';
import { syncStore } from '../../../../server/sync-config';

export const prerender = false;

export const GET: APIRoute = ({ params, request, clientAddress }) => {
  const client = clientKey(request.headers.get('x-forwarded-for'), clientAddress);
  return tooMany(requests.take(client)) ?? handleShare(params.id!, params.token!, syncStore());
};
