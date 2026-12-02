import { DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { writePool } from '../../../database/index.js';
import { s3 } from '../helpers/videoModeration.shared.js';

export const TEMP_AUDIO_PREFIX = 'temp/audio-tracks/';
const DEFAULT_MAX_AGE_HOURS = 24;

export async function cleanupTempAudioTracks({
  signal,
  batchSize = 100,
  maxAgeHours = DEFAULT_MAX_AGE_HOURS,
  cursor = null,
  now = Date.now(),
  logger = console,
  s3Client = s3,
  bucket = process.env.R2_BUCKET,
} = {}) {
  signal?.throwIfAborted();

  if (!bucket) {
    throw new Error('Missing R2_BUCKET; temp audio track cleanup cannot run');
  }

  const cutoffMs = now - maxAgeHours * 60 * 60 * 1000;

  const listResponse = await s3Client.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: TEMP_AUDIO_PREFIX,
      MaxKeys: batchSize,
      ...(cursor ? { ContinuationToken: cursor } : {}),
    }),
    { abortSignal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000) },
  );

  const contents = Array.isArray(listResponse?.Contents) ? listResponse.Contents : [];
  let expired = 0;
  let deleted = 0;
  let failed = 0;

  for (const obj of contents) {
    signal?.throwIfAborted();
    const key = obj?.Key;
    if (!key || !key.startsWith(TEMP_AUDIO_PREFIX)) continue;

    const lastModifiedMs = obj?.LastModified ? new Date(obj.LastModified).getTime() : NaN;
    if (!Number.isFinite(lastModifiedMs) || lastModifiedMs > cutoffMs) continue;

    expired++;
    try {
      await s3Client.send(
        new DeleteObjectCommand({ Bucket: bucket, Key: key }),
        { abortSignal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000) },
      );
      deleted++;
      await writePool
        .query(
          `UPDATE public.video_audio_track_uploads
           SET deleted_at = COALESCE(deleted_at, NOW())
           WHERE r2_key = $1 AND deleted_at IS NULL`,
          [key],
        )
        .catch(() => {});
    } catch (error) {
      if (error?.$metadata?.httpStatusCode === 404 || error?.name === 'NoSuchKey') {
        deleted++;
        await writePool
          .query(
            `UPDATE public.video_audio_track_uploads
             SET deleted_at = COALESCE(deleted_at, NOW())
             WHERE r2_key = $1 AND deleted_at IS NULL`,
            [key],
          )
          .catch(() => {});
      } else {
        failed++;
        console.warn('[temp-audio-cleanup] R2 delete failed:', {
          key,
          message: error?.message || 'Unknown error',
        });
      }
    }
  }

  // Also mark stale DB rows whose R2 file is already gone (when on the final page).
  const nextCursor = listResponse?.IsTruncated ? listResponse?.NextContinuationToken || null : null;

  if (!nextCursor) {
    const { rows: staleRows } = await writePool.query(
      `SELECT id, r2_key
       FROM public.video_audio_track_uploads
       WHERE deleted_at IS NULL
         AND created_at < NOW() - make_interval(hours => $1::int)
       ORDER BY created_at ASC, id ASC
       LIMIT $2`,
      [maxAgeHours, batchSize],
    );

    for (const row of staleRows) {
      signal?.throwIfAborted();
      try {
        await s3Client.send(
          new DeleteObjectCommand({ Bucket: bucket, Key: row.r2_key }),
          { abortSignal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000) },
        );
        deleted++;
        await writePool
          .query(
            `UPDATE public.video_audio_track_uploads
             SET deleted_at = COALESCE(deleted_at, NOW())
             WHERE id = $1 AND deleted_at IS NULL`,
            [row.id],
          )
          .catch(() => {});
      } catch (error) {
        if (error?.$metadata?.httpStatusCode === 404 || error?.name === 'NoSuchKey') {
          await writePool
            .query(
              `UPDATE public.video_audio_track_uploads
               SET deleted_at = COALESCE(deleted_at, NOW())
               WHERE id = $1 AND deleted_at IS NULL`,
              [row.id],
            )
            .catch(() => {});
        } else {
          failed++;
        }
      }
    }
  }

  if (expired || deleted || failed) {
    logger.log(
      `[temp-audio-cleanup] scanned=${contents.length} expired=${expired} deleted=${deleted} failed=${failed}`,
    );
  }

  return {
    scanned: contents.length,
    expired,
    deleted,
    failed,
    nextCursor,
    runAgainImmediately: Boolean(nextCursor),
  };
}
