import { S3Client } from '@aws-sdk/client-s3';
import { createMemoryStore, type ObjectStore } from './object-store';
import { createS3Store } from './s3-store';

declare global {
  // eslint-disable-next-line no-var
  var __cauldronSyncStore: ObjectStore | undefined;
}

let s3Store: ObjectStore | undefined;

/** The store for this process, or null when sync isn't configured. Reads the environment at request time. */
export function syncStore(): ObjectStore | null {
  const bucket = process.env.AWS_BUCKET;
  if (bucket) {
    s3Store ??= createS3Store({
      bucket,
      client: new S3Client({
        region: process.env.AWS_REGION ?? process.env.AWS_DEFAULT_REGION ?? 'eu-central-1',
        ...(process.env.AWS_ENDPOINT ? { endpoint: process.env.AWS_ENDPOINT, forcePathStyle: true } : {}),
      }),
    });
    return s3Store;
  }
  if (import.meta.env.DEV) return (globalThis.__cauldronSyncStore ??= createMemoryStore());
  return null;
}
