export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const idPattern = /^[A-Za-z0-9_-]{1,64}$/;

export function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function newWriteSecret(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function readTokenFor(writeSecret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(writeSecret));
  return base64url(new Uint8Array(digest));
}

export function objectKey(id: string, readToken: string): string {
  return `characters/${id}-${readToken}.json`;
}

export function editLink(origin: string, id: string, secret: string): string {
  return `${origin}/link/#c=${id}&k=${secret}`;
}

export function viewLink(origin: string, id: string, token: string): string {
  return `${origin}/view/#c=${id}&r=${token}`;
}

export function parseLinkFragment(hash: string): { id: string; secret?: string; token?: string } | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const id = params.get('c');
  const secret = params.get('k');
  const token = params.get('r');
  if (!id || !idPattern.test(id)) return null;
  if (secret && tokenPattern.test(secret)) return { id, secret };
  if (token && tokenPattern.test(token)) return { id, token };
  return null;
}
