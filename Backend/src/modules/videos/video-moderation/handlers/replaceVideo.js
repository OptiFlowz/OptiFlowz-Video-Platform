import { randomUUID } from 'node:crypto';
import Mux from '@mux/mux-node';
import { readPool, writePool } from '../../../../database/index.js';
import { HttpError } from '../../../../common/httpError.js';
import {
  buildMuxAssetSettings,
  formatReplacementPassthrough,
  isValidUuid,
  parseMuxUploadOptions,
} from '../../helpers/muxUploadOptions.js';

const mux = new Mux({
  tokenId: process.env.MUX_TOKEN_ID,
  tokenSecret: process.env.MUX_TOKEN_SECRET,
});

const requestOptions = { maxRetries: 0, timeout: 10000 };

async function cancelUploadBestEffort(uploadId) {
  if (!uploadId) return;
  try {
    await mux.video.uploads.cancel(uploadId, requestOptions);
  } catch (error) {
    if (![400, 404].includes(error?.status)) {
      console.warn('Failed to cancel Mux replacement upload:', {
        uploadId,
        status: error?.status ?? null,
      });
    }
  }
}

async function deleteAssetBestEffort(assetId) {
  if (!assetId) return;
  try {
    await mux.video.assets.delete(assetId, requestOptions);
  } catch (error) {
    if (error?.status !== 404) {
      console.warn('Failed to delete cancelled Mux replacement asset:', {
        assetId,
        status: error?.status ?? null,
      });
    }
  }
}

function parseOptionalBoolean(value, fieldName, defaultValue = false) {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'boolean') {
    throw new HttpError(400, { message: `${fieldName} must be a boolean` });
  }
  return value;
}

export async function initiateVideoReplacementInternal(
  { params: routeParams, body: inputBody },
  actorUserId = null,
) {
  const userId = actorUserId || null;
  if (!userId) throw new HttpError(401, { message: 'Unauthorized' });

  const videoId = routeParams?.videoId;
  if (!isValidUuid(videoId)) {
    throw new HttpError(400, { message: 'Invalid video ID' });
  }

  const {
    normalizeAudio,
    generateSubtitles,
    languageCode,
    languageName,
  } = parseMuxUploadOptions(inputBody);
  const resetChapters = parseOptionalBoolean(inputBody?.reset_chapters, 'reset_chapters', false);
  const resetWatchProgress = parseOptionalBoolean(
    inputBody?.reset_watch_progress,
    'reset_watch_progress',
    false,
  );

  const client = await writePool.connect();
  let createdUploadId = null;
  let supersededUploadId = null;
  let commitAttempted = false;
  try {
    await client.query('BEGIN');

    const { rows: videoRows } = await client.query(
      `SELECT id, title, playback_policy, mux_status, mux_asset_id,
              live_stream_id, mux_recording_completed_at
       FROM public.videos
       WHERE id = $1
       FOR UPDATE`,
      [videoId],
    );
    const video = videoRows[0];
    if (!video || video.mux_status === 'deleted') {
      throw new HttpError(404, { message: 'Video not found' });
    }
    if (video.live_stream_id && !video.mux_recording_completed_at) {
      throw new HttpError(409, { message: 'Cannot replace an active live stream recording' });
    }

    const playbackPolicy = video.playback_policy || 'signed';
    if (playbackPolicy !== 'public' && playbackPolicy !== 'signed') {
      throw new HttpError(409, { message: 'Video playback policy is not configured' });
    }

    const { rows: activeRows } = await client.query(
      `SELECT id, mux_upload_id, status
       FROM public.video_replacements
       WHERE video_id = $1 AND status IN ('waiting', 'preparing')
       FOR UPDATE`,
      [videoId],
    );
    const active = activeRows[0];
    if (active) {
      if (active.status === 'preparing') {
        throw new HttpError(409, { message: 'A video replacement is already being processed' });
      }
      supersededUploadId = active.mux_upload_id;
      await client.query(
        `UPDATE public.video_replacements
         SET status = 'cancelled', updated_at = NOW()
         WHERE id = $1`,
        [active.id],
      );
    }

    const replacementId = randomUUID();
    const title = String(video.title || 'Untitled video').trim() || 'Untitled video';

    let upload;
    try {
      upload = await mux.video.uploads.create(
        {
          cors_origin: '*',
          new_asset_settings: buildMuxAssetSettings({
            playbackPolicy,
            normalizeAudio,
            generateSubtitles,
            languageCode,
            languageName,
            title,
            videoId,
            userId,
            passthrough: formatReplacementPassthrough(replacementId),
          }),
        },
        requestOptions,
      );
    } catch (muxError) {
      console.error('Mux replacement upload creation failed:', {
        videoId,
        status: muxError?.status ?? null,
      });
      throw new HttpError(502, { message: 'Failed to create Mux upload URL for video replacement' });
    }
    createdUploadId = upload.id;

    await client.query(
      `INSERT INTO public.video_replacements (
         id, video_id, initiated_by, mux_upload_id, status,
         normalize_audio, generate_subtitles, subtitle_language_code, subtitle_language_name,
         reset_chapters, reset_watch_progress
       )
       VALUES ($1, $2, $3, $4, 'waiting', $5, $6, $7, $8, $9, $10)`,
      [
        replacementId,
        videoId,
        userId,
        upload.id,
        normalizeAudio,
        generateSubtitles,
        languageCode,
        languageName,
        resetChapters,
        resetWatchProgress,
      ],
    );

    commitAttempted = true;
    await client.query('COMMIT');

    if (supersededUploadId) {
      await cancelUploadBestEffort(supersededUploadId);
    }

    return {
      replacement_id: replacementId,
      video_id: videoId,
      status: 'waiting',
      playback_policy: playbackPolicy,
      normalize_audio: normalizeAudio,
      generate_subtitles: generateSubtitles,
      ...(generateSubtitles
        ? { language_code: languageCode, language_name: languageName }
        : {}),
      reset_chapters: resetChapters,
      reset_watch_progress: resetWatchProgress,
      upload: {
        upload_id: upload.id,
        upload_url: upload.url,
      },
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (createdUploadId && !commitAttempted) {
      await cancelUploadBestEffort(createdUploadId);
    }
    if (err instanceof HttpError) throw err;
    if (err?.code === '23505') {
      throw new HttpError(409, { message: 'A video replacement is already in progress' });
    }
    console.error('replace video initiate error:', err);
    throw new HttpError(500, { message: 'Server error' });
  } finally {
    client.release();
  }
}

export async function getVideoReplacementStatusInternal({ params: routeParams }) {
  const videoId = routeParams?.videoId;
  if (!isValidUuid(videoId)) {
    throw new HttpError(400, { message: 'Invalid video ID' });
  }

  const { rows: videoRows } = await readPool.query(
    `SELECT id, mux_status FROM public.videos WHERE id = $1 LIMIT 1`,
    [videoId],
  );
  if (!videoRows[0] || videoRows[0].mux_status === 'deleted') {
    throw new HttpError(404, { message: 'Video not found' });
  }

  const { rows } = await readPool.query(
    `SELECT id, video_id, initiated_by, mux_upload_id, mux_asset_id, status,
            previous_mux_asset_id, previous_asset_deleted_at,
            normalize_audio, generate_subtitles, subtitle_language_code, subtitle_language_name,
            reset_chapters, reset_watch_progress, error_message,
            created_at, updated_at, completed_at
     FROM public.video_replacements
     WHERE video_id = $1
     ORDER BY (status IN ('waiting', 'preparing')) DESC, created_at DESC, id DESC
     LIMIT 1`,
    [videoId],
  );

  return {
    video_id: videoId,
    replacement: rows[0] || null,
  };
}

export async function cancelVideoReplacementInternal({ params: routeParams }) {
  const videoId = routeParams?.videoId;
  if (!isValidUuid(videoId)) {
    throw new HttpError(400, { message: 'Invalid video ID' });
  }

  const client = await writePool.connect();
  let active = null;
  try {
    await client.query('BEGIN');

    const { rows: videoRows } = await client.query(
      `SELECT id, mux_status FROM public.videos WHERE id = $1 FOR UPDATE`,
      [videoId],
    );
    if (!videoRows[0] || videoRows[0].mux_status === 'deleted') {
      throw new HttpError(404, { message: 'Video not found' });
    }

    const { rows: activeRows } = await client.query(
      `SELECT id, mux_upload_id, mux_asset_id, status
       FROM public.video_replacements
       WHERE video_id = $1 AND status IN ('waiting', 'preparing')
       FOR UPDATE`,
      [videoId],
    );
    active = activeRows[0];
    if (!active) {
      throw new HttpError(404, { message: 'No active video replacement found' });
    }

    await client.query(
      `UPDATE public.video_replacements
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1`,
      [active.id],
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err instanceof HttpError) throw err;
    console.error('cancel video replacement error:', err);
    throw new HttpError(500, { message: 'Server error' });
  } finally {
    client.release();
  }

  if (active.status === 'waiting') {
    await cancelUploadBestEffort(active.mux_upload_id);
  }
  if (active.mux_asset_id) {
    await deleteAssetBestEffort(active.mux_asset_id);
  }

  return {
    success: true,
    video_id: videoId,
    replacement_id: active.id,
    status: 'cancelled',
  };
}
