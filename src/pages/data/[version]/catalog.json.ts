import type { APIRoute } from 'astro';
import { coreCatalog } from '../../../catalog/core';

export const prerender = true;
export const getStaticPaths = () => [{ params: { version: __APP_VERSION__ } }];

export const GET: APIRoute = () => new Response(JSON.stringify(coreCatalog), {
  headers: { 'Content-Type': 'application/json' },
});
