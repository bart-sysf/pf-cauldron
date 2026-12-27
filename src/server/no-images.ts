import type { APIRoute } from 'astro';

// The app resizes no images, so the image service that Astro adds is replaced by nothing.
export const prerender = false;

export const ALL: APIRoute = () => new Response(null, { status: 404 });
