import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { writePool } from '../../../database/index.js';
import { s3 } from './videoModeration.shared.js';

export async function cleanupAudioTrackTempUpload(trackId) {
  if (!trackId) return false;

  const { rows } = await writePool.query(
    `SELECT id, r2_key
     FROM public.video_audio_track_uploads
     WHERE mux_track_id = $1 AND deleted_at IS NULL
     LIMIT 1`,
    [trackId],
  );
  const record = rows[0];
  if (!record) return false;

  const bucket = process.env.R2_BUCKET;
  if (!bucket) return false;

  try {
    await s3.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: record.r2_key }),
      { abortSignal: AbortSignal.timeout(10000) },
    );
  } catch (error) {
    if (error?.$metadata?.httpStatusCode !== 404 && error?.name !== 'NoSuchKey') {
      console.warn('[Audio track temp R2 cleanup failed]', {
        trackId,
        key: record.r2_key,
        message: error?.message || 'Unknown error',
      });
      return false;
    }
  }

  await writePool
    .query(
      `UPDATE public.video_audio_track_uploads
       SET deleted_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL`,
      [record.id],
    )
    .catch(() => {});

  return true;
}
