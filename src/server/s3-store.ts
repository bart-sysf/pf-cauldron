import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import type { ObjectStore } from './object-store';

type S3Error = { name?: string; $metadata?: { httpStatusCode?: number } };

export function createS3Store({ client, bucket }: { client: S3Client; bucket: string }): ObjectStore {
  return {
    async get(key) {
      try {
        const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return { body: (await response.Body?.transformToString()) ?? '', etag: response.ETag ?? '' };
      } catch (error) {
        const { name, $metadata } = error as S3Error;
        if (name === 'NoSuchKey' || $metadata?.httpStatusCode === 404) return null;
        throw error;
      }
    },
    async put(key, body, condition) {
      try {
        const response = await client.send(new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: 'application/json',
          ...('ifNoneMatch' in condition ? { IfNoneMatch: condition.ifNoneMatch } : { IfMatch: condition.ifMatch }),
        }));
        return { ok: true, etag: response.ETag ?? '' };
      } catch (error) {
        const status = (error as S3Error).$metadata?.httpStatusCode;
        if (status === 412 || status === 409) return { ok: false, reason: 'precondition' };
        throw error;
      }
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}
