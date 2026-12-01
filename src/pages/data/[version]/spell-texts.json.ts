import type { APIRoute } from 'astro';
import { allSpellTexts } from '../../../catalog/spell-texts';

export const prerender = true;
export const getStaticPaths = () => [{ params: { version: __APP_VERSION__ } }];

export const GET: APIRoute = () => new Response(JSON.stringify({ entries: [...allSpellTexts().values()] }), {
  headers: { 'Content-Type': 'application/json' },
});
