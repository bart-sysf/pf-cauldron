/**
 * What the Share button sends. The link sits in `text`, with no separate `url` field, so apps that drop `url` (such as
 * Outlook) still show it and apps that append `url` to the text don't show it twice.
 */
export function shareData(name: string, url: string, key: string) {
  return {
    title: `${name} in Cauldron`,
    text: `${name} in Cauldron (${key === 'edit' ? 'edit' : 'read-only'} link): ${url}`,
  };
}
