import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { addScriptPolicy } from '../scripts/script-policy.mjs';

const hash = (source: string) => `'sha256-${createHash('sha256').update(source).digest('base64')}'`;
const page = (body: string) => `<!DOCTYPE html><html><head><meta charset="utf-8">${body}</head></html>`;
const policy = (...sources: string[]) => `<meta charset="utf-8"><meta http-equiv="content-security-policy" content="script-src 'self'${sources.map((source) => ` ${hash(source)}`).join('')}">`;

describe('script policy', () => {
  it('allows each inline script, and nothing for a script with src', () => {
    const html = page('<script>one()</script><script type="module" src="/a.js"></script><script type="module">two();\n</script>');
    expect(addScriptPolicy(html)).toBe(html.replace('<meta charset="utf-8">', policy('one()', 'two();\n')));
  });

  it('ends a script at an end tag with spaces or attributes, as a browser does', () => {
    const html = page('<script>one()</script ><script>two()</SCRIPT\n data-x><script>three()</script>');
    expect(addScriptPolicy(html)).toBe(html.replace('<meta charset="utf-8">', policy('one()', 'two()', 'three()')));
  });

  it('names the same script once', () => {
    const html = page('<script>one()</script><script>one()</script>');
    expect(addScriptPolicy(html)).toBe(html.replace('<meta charset="utf-8">', policy('one()')));
  });

  it('refuses a page without the charset tag', () => {
    expect(() => addScriptPolicy('<html><head></head></html>')).toThrow();
  });
});
