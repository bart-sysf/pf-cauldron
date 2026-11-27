/** "just now", "5 min ago", "2 h ago", "3 days ago". An unknown or future time reads as "just now". */
export function relativeTime(iso: string | null | undefined, now: Date): string {
  const then = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(then)) return 'earlier';
  const seconds = Math.max(0, Math.floor((now.getTime() - then) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

export const syncStatusLabels = {
  synced: 'Synced',
  syncing: 'Syncing…',
  offline: 'Sync offline',
  conflict: 'Sync conflict',
  unavailable: 'Sync unavailable',
} as const;
