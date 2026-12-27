import { busyMessage, type SyncResponse } from './sync-client';

export const linkMessages = {
  incomplete: 'This sync link is incomplete. Copy it again from the other device.',
  gone: "This character isn't synced anymore. Turn on sync again on the device that has it.",
  offline: "You're offline. Connect and reload this page.",
  unavailable: "Sync isn't available on this server.",
  newer: 'This character was saved by a newer version of Cauldron. Reload to update.',
  failed: 'Sync failed. Reload this page to try again.',
};

/** The message for an answer to opening a link that isn't `ok`. */
export function linkError(response: Exclude<SyncResponse, { kind: 'ok' }>): string {
  if (response.kind === 'offline') return linkMessages.offline;
  if (response.status === 404) return linkMessages.gone;
  if (response.status === 503) return linkMessages.unavailable;
  if (response.status === 429) return busyMessage;
  return linkMessages.failed;
}
