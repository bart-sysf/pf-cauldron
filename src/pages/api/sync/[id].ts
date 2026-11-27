import type { APIRoute } from 'astro';
import { handleSync } from '../../../server/sync-api';
import { syncStore } from '../../../server/sync-config';

export const prerender = false;

const handle: APIRoute = ({ params, request }) => handleSync(request, params.id!, syncStore(), () => new Date());

export const GET = handle;
export const PUT = handle;
export const DELETE = handle;
export const ALL = handle;
