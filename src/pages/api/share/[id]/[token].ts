import type { APIRoute } from 'astro';
import { handleShare } from '../../../../server/sync-api';
import { syncStore } from '../../../../server/sync-config';

export const prerender = false;

export const GET: APIRoute = ({ params }) => handleShare(params.id!, params.token!, syncStore());
