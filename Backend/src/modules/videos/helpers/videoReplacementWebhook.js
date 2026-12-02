import Mux from '@mux/mux-node';
import { writePool } from '../../../database/index.js';
import { HttpError } from '../../../common/httpError.js';
import { scheduleOverview } from '../../video-indexing/indexing.service.js';
import { parseReplacementPassthrough } from './muxUploadOptions.js';

const UPLOAD_EVENTS = new Set([
  'video.upload.asset_created',
  'video.upload.errored',
  'video.upload.cancelled',
  'video.upload.timed_out',
]);

const requestOptions = { maxRetries: 0, timeout: 10000 };

function getDefaultThumbnailUrl(playbackId) {
  return `https://image.mux.com/${playbackId}/thumbnail.jpg?time=0`;
}

function isMuxThumbnailUrl(url) {
  if (!url) return false;
  try {
    return new URL(url).hostname === 'image.mux.com';
  } catch {
    return false;
  }
}

function extractMuxErrorMessage(data, fallback) {
  const messages = data?.errors?.messages;
  if (Array.isArray(messages) && messages.length) {
    return messages.map(String).join('; ').slice(0, 500);
  }
  const single =
    data?.error?.message ||
    data?.errors?.message ||
    data?.error?.type ||
    data?.errors?.type ||
    fallback;
  return String(single).slice(0, 500);
}

export async function deleteMuxAssetBestEffort(assetId, muxClient = new Mux()) {
  if (!assetId) return true;
  try {
    await muxClient.video.assets.delete(assetId, requestOptions);
    return true;
  } catch (error) {
    if (error?.status === 404) return true;
    console.warn('[Mux replacement cleanup failed]', {
      assetId,
      status: Number.isInteger(error?.status) ? error.status : null,
    });
    return false;
  }
}

async function ensureAssetPlaybackPolicy(assetId, desiredPolicy, data, muxClient = new Mux()) {
  const matching = data.playback_ids?.find((p) => p.policy === desiredPolicy);
  if (matching?.id) return matching.id;

  const assets = muxClient.video.assets;
  const asset = await assets.retrieve(assetId, requestOptions);
  let playback = asset.playback_ids?.find((p) => p.policy === desiredPolicy);
  if (!playback) {
    playback = await assets.createPlaybackId(assetId, { policy: desiredPolicy }, requestOptions);
  }
  if (!playback?.id || playback.policy !== desiredPolicy) {
    throw new HttpError(502, { message: 'Mux returned an invalid replacement playback ID' });
  }
  for (const existing of asset.playback_ids ?? []) {
    if (existing.policy === desiredPolicy) continue;
    try {
      await assets.deletePlaybackId(assetId, existing.id, requestOptions);
    } catch (error) {
      if (error?.status !== 404) throw error;
    }
  }
  return playback.id;
}

async function handleUploadEvent(type, data) {
  const uploadId = data?.id || null;
  const replacementId = parseReplacementPassthrough(data?.new_asset_settings?.passthrough);
  if (!uploadId && !replacementId) return { handled: false };

  const lookup = replacementId
    ? await writePool.query(
        `SELECT id, video_id, status, mux_asset_id
         FROM public.video_replacements
         WHERE id = $1
         LIMIT 1`,
        [replacementId],
      )
    : await writePool.query(
        `SELECT id, video_id, status, mux_asset_id
         FROM public.video_replacements
         WHERE mux_upload_id = $1
         LIMIT 1`,
        [uploadId],
      );

  const replacement = lookup.rows[0];
  if (!replacement) return { handled: Boolean(replacementId) };

  if (type === 'video.upload.asset_created') {
    const assetId = data?.asset_id || null;
    if (!assetId) return { handled: true };

    if (replacement.status === 'waiting') {
      await writePool.query(
        `UPDATE public.video_replacements
         SET status = 'preparing',
             mux_asset_id = COALESCE(mux_asset_id, $2),
             updated_at = NOW()
         WHERE id = $1 AND status = 'waiting'`,
        [replacement.id, assetId],
      );
    } else if (['cancelled', 'timed_out'].includes(replacement.status)) {
      await writePool.query(
        `UPDATE public.video_replacements
         SET mux_asset_id = COALESCE(mux_asset_id, $2),
             updated_at = NOW()
         WHERE id = $1`,
        [replacement.id, assetId],
      );
      await deleteMuxAssetBestEffort(assetId);
    }
    return { handled: true };
  }

  if (type === 'video.upload.errored') {
    const message = extractMuxErrorMessage(data, 'Mux upload failed');
    await writePool.query(
      `UPDATE public.video_replacements
       SET status = 'errored',
           error_message = $2,
           updated_at = NOW()
       WHERE id = $1 AND status IN ('waiting', 'preparing')`,
      [replacement.id, message],
    );
    return { handled: true };
  }

  if (type === 'video.upload.cancelled') {
    await writePool.query(
      `UPDATE public.video_replacements
       SET status = 'cancelled',
           updated_at = NOW()
       WHERE id = $1 AND status = 'waiting'`,
      [replacement.id],
    );
    return { handled: true };
  }

  if (type === 'video.upload.timed_out') {
    await writePool.query(
      `UPDATE public.video_replacements
       SET status = 'timed_out',
           error_message = COALESCE(error_message, 'Upload timed out before a file was received'),
           updated_at = NOW()
       WHERE id = $1 AND status = 'waiting'`,
      [replacement.id],
    );
    return { handled: true };
  }

  return { handled: false };
}

async function handleReplacementAssetReady(replacementId, muxAssetId, data) {
  if (!muxAssetId) {
    throw new HttpError(400, { message: 'Missing Mux asset ID' });
  }

  const preLookup = await writePool.query(
    `SELECT r.id, r.video_id, v.live_stream_id
     FROM public.video_replacements r
     LEFT JOIN public.videos v ON v.id = r.video_id
     WHERE r.id = $1
     LIMIT 1`,
    [replacementId],
  );
  const preRow = preLookup.rows[0];
  if (!preRow) {
    return { handled: true };
  }

  const durationSeconds = Math.max(0, Math.round(Number(data?.duration || 0)));
  const uploadId = data?.upload_id || null;

  const client = await writePool.connect();
  let oldAssetIdToDelete = null;
  let orphanAssetIdToDelete = null;
  let reconcileTarget = null;
  let completedReplacementId = null;

  try {
    await client.query('BEGIN');

    // Keep global lock order: live_streams -> videos -> video_replacements.
    if (preRow.live_stream_id) {
      await client.query(`SELECT id FROM public.live_streams WHERE id = $1 FOR UPDATE`, [
        preRow.live_stream_id,
      ]);
    }

    const { rows: videoRows } = await client.query(
      `SELECT id, mux_asset_id, mux_playback_id, mux_status, playback_policy,
              thumbnail_url, mux_thumbnail_time, live_stream_id
       FROM public.videos
       WHERE id = $1
       FOR UPDATE`,
      [preRow.video_id],
    );
    const video = videoRows[0];

    const { rows: repRows } = await client.query(
      `SELECT * FROM public.video_replacements WHERE id = $1 FOR UPDATE`,
      [replacementId],
    );
    const replacement = repRows[0];

    if (!replacement) {
      await client.query('COMMIT');
      return { handled: true };
    }

    // Idempotent retry after already completing the swap.
    if (replacement.status === 'completed' && replacement.mux_asset_id === muxAssetId) {
      if (replacement.previous_mux_asset_id && !replacement.previous_asset_deleted_at) {
        oldAssetIdToDelete = replacement.previous_mux_asset_id;
        completedReplacementId = replacement.id;
      }
      if (video && video.mux_status !== 'deleted') {
        reconcileTarget = { assetId: muxAssetId, videoId: video.id };
      }
      await client.query('COMMIT');
    } else if (
      !video ||
      video.mux_status === 'deleted' ||
      !['waiting', 'preparing'].includes(replacement.status)
    ) {
      // Stale / cancelled / timed-out replacement: preserve current video and delete orphan asset.
      await client.query(
        `UPDATE public.video_replacements
         SET mux_asset_id = COALESCE(mux_asset_id, $2),
             updated_at = NOW()
         WHERE id = $1`,
        [replacement.id, muxAssetId],
      );
      orphanAssetIdToDelete = muxAssetId;
      await client.query('COMMIT');
    } else {
      const desiredPolicy = video.playback_policy || 'signed';
      const newPlaybackId = await ensureAssetPlaybackPolicy(muxAssetId, desiredPolicy, data);
      const oldAssetId =
        video.mux_asset_id && video.mux_asset_id !== muxAssetId ? video.mux_asset_id : null;

      // Preserve custom thumbnails stored outside Mux (e.g. R2); refresh Mux-generated ones.
      const keepCustomThumbnail = Boolean(video.thumbnail_url) && !isMuxThumbnailUrl(video.thumbnail_url);
      const nextThumbnailUrl = keepCustomThumbnail
        ? video.thumbnail_url
        : newPlaybackId
          ? getDefaultThumbnailUrl(newPlaybackId)
          : null;

      let nextThumbnailTime = video.mux_thumbnail_time;
      if (
        durationSeconds > 0 &&
        nextThumbnailTime !== null &&
        nextThumbnailTime !== undefined &&
        Number(nextThumbnailTime) >= durationSeconds
      ) {
        nextThumbnailTime = 0;
      }

      if (video.live_stream_id && oldAssetId) {
        await client.query(
          `UPDATE public.live_streams
           SET mux_deleted_asset_ids =
             ARRAY(SELECT DISTINCT unnest(array_append(mux_deleted_asset_ids, $2::text)))
           WHERE id = $1`,
          [video.live_stream_id, oldAssetId],
        );
      }

      await client.query(
        `UPDATE public.videos
         SET mux_status = 'ready',
             mux_upload_id = COALESCE($2::text, mux_upload_id),
             mux_asset_id = $3::text,
             mux_playback_id = $4::text,
             mux_playback_id_pending_deletion = NULL,
             duration_seconds = $5::integer,
             thumbnail_url = $6::text,
             mux_thumbnail_time = $7::double precision,
             chapters = CASE WHEN $8::boolean THEN NULL ELSE chapters END,
             updated_at = NOW()
         WHERE id = $1`,
        [
          video.id,
          uploadId || replacement.mux_upload_id,
          muxAssetId,
          newPlaybackId,
          durationSeconds,
          nextThumbnailUrl,
          nextThumbnailTime,
          replacement.reset_chapters === true,
        ],
      );

      if (replacement.reset_watch_progress) {
        await client.query(`DELETE FROM public.watch_progress WHERE video_id = $1`, [video.id]);
      } else if (durationSeconds > 0) {
        await client.query(
          `UPDATE public.watch_progress
           SET progress_seconds = $2::integer,
               percentage_watched = 100
           WHERE video_id = $1 AND progress_seconds > $2::integer`,
          [video.id, durationSeconds],
        );
      }

      if (replacement.reset_chapters) {
        await scheduleOverview(client, video.id);
      }

      await client.query(
        `UPDATE public.video_replacements
         SET status = 'completed',
             mux_asset_id = $2::text,
             previous_mux_asset_id = $3::text,
             previous_asset_deleted_at = CASE WHEN $3::text IS NULL THEN NOW() ELSE NULL END,
             error_message = NULL,
             completed_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [replacement.id, muxAssetId, oldAssetId],
      );

      oldAssetIdToDelete = oldAssetId;
      completedReplacementId = replacement.id;
      reconcileTarget = { assetId: muxAssetId, videoId: video.id };
      await client.query('COMMIT');
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (
      error?.code === '23514' &&
      error?.constraint === 'quiz_requirements_watch_seconds_duration_check'
    ) {
      await writePool
        .query(
          `UPDATE public.video_replacements
           SET status = 'errored',
               mux_asset_id = COALESCE(mux_asset_id, $2::text),
               error_message = $3::text,
               updated_at = NOW()
           WHERE id = $1 AND status IN ('waiting', 'preparing')`,
          [
            replacementId,
            muxAssetId,
            'Replacement video duration is shorter than an existing quiz watch-time requirement',
          ],
        )
        .catch(() => {});
      await deleteMuxAssetBestEffort(muxAssetId);
      return { handled: true, reconcile: null };
    }
    throw error;
  } finally {
    client.release();
  }

  if (orphanAssetIdToDelete) {
    await deleteMuxAssetBestEffort(orphanAssetIdToDelete);
  }

  if (oldAssetIdToDelete && completedReplacementId) {
    const deleted = await deleteMuxAssetBestEffort(oldAssetIdToDelete);
    if (deleted) {
      await writePool
        .query(
          `UPDATE public.video_replacements
           SET previous_asset_deleted_at = COALESCE(previous_asset_deleted_at, NOW()),
               updated_at = NOW()
           WHERE id = $1`,
          [completedReplacementId],
        )
        .catch(() => {});
    }
  }

  return { handled: true, reconcile: reconcileTarget };
}

export async function handleVideoReplacementMuxEvent(event) {
  const type = event?.type;
  const data = event?.data;
  if (!type || !data) return { handled: false };

  if (UPLOAD_EVENTS.has(type)) {
    return handleUploadEvent(type, data);
  }

  const muxAssetId = data.id || event?.object?.id || null;
  const replacementId = parseReplacementPassthrough(data.passthrough);

  if (type === 'video.asset.ready') {
    if (!replacementId) return { handled: false };
    return handleReplacementAssetReady(replacementId, muxAssetId, data);
  }

  if (type === 'video.asset.errored') {
    if (!replacementId) return { handled: false };
    const message = extractMuxErrorMessage(data, 'Mux asset processing failed');
    await writePool.query(
      `UPDATE public.video_replacements
       SET status = 'errored',
           mux_asset_id = COALESCE(mux_asset_id, $2),
           error_message = $3,
           updated_at = NOW()
       WHERE id = $1 AND status IN ('waiting', 'preparing')`,
      [replacementId, muxAssetId, message],
    );
    return { handled: true };
  }

  if (type === 'video.asset.deleted') {
    if (muxAssetId) {
      // Deleting an old replaced asset must never delete the video row.
      const { rows: marked } = await writePool.query(
        `UPDATE public.video_replacements
         SET previous_asset_deleted_at = COALESCE(previous_asset_deleted_at, NOW()),
             updated_at = NOW()
         WHERE previous_mux_asset_id = $1
         RETURNING id`,
        [muxAssetId],
      );
      if (marked.length) return { handled: true };
    }

    if (replacementId) {
      const { rows } = await writePool.query(
        `SELECT status FROM public.video_replacements WHERE id = $1 LIMIT 1`,
        [replacementId],
      );
      // Orphan / cancelled / errored replacement asset deletion must never delete the video row.
      if (!rows[0] || rows[0].status !== 'completed') {
        return { handled: true };
      }
      // If a completed replacement asset is later deleted directly in Mux, fall through
      // so the video row is only deleted when mux_asset_id still points to this asset.
    }
    return { handled: false };
  }

  return { handled: false };
}
