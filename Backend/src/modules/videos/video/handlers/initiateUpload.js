import { scheduleOverview } from '../../../video-indexing/indexing.service.js';
import Mux from '@mux/mux-node';
import { writePool } from '../../../../database/index.js';
import { HttpError } from '../../../../common/httpError.js';
import {
  buildMuxAssetSettings,
  parseMuxUploadOptions,
} from '../../helpers/muxUploadOptions.js';

const mux = new Mux({
  tokenId: process.env.MUX_TOKEN_ID,
  tokenSecret: process.env.MUX_TOKEN_SECRET,
});

export async function initiateUploadInternal({ body: inputBody }, actorUserId = null) {
  const userId = actorUserId || null;
  if (!userId) throw new HttpError(401, { message: 'Unauthorized' });

  const title = String(inputBody?.title ?? '').trim();
  const playbackPolicy = inputBody?.playback_policy === undefined
    ? 'signed'
    : inputBody.playback_policy;

  if (!title) {
    throw new HttpError(400, { message: 'title is required' });
  }

  if (playbackPolicy !== 'public' && playbackPolicy !== 'signed') {
    throw new HttpError(400, { message: 'playback_policy must be public or signed' });
  }

  const {
    normalizeAudio,
    generateSubtitles,
    languageCode,
    languageName,
  } = parseMuxUploadOptions(inputBody);

  const client = await writePool.connect();
  let createdUploadId = null;
  let commitAttempted = false;
  try {
    await client.query('BEGIN');

    const insertSql = `
            INSERT INTO public.videos (title, uploaded_by, playback_policy)
            VALUES ($1, $2, $3)
            RETURNING id
            `;
    const { rows: createdRows } = await client.query(insertSql, [title, userId, playbackPolicy]);
    const videoId = createdRows[0]?.id;

    // 2) Kreiraj Mux direct upload sa opcionim normalize_audio i auto captions
    const upload = await mux.video.uploads.create({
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
        passthrough: String(videoId),
      }),
    });
    createdUploadId = upload.id;

    await client.query(`UPDATE public.videos SET mux_upload_id = $1 WHERE id = $2`, [
      upload.id,
      videoId,
    ]);

    await scheduleOverview(client, videoId);
    commitAttempted = true;
    await client.query('COMMIT');

    return {
      video_id: videoId,
      playback_policy: playbackPolicy,
      normalize_audio: normalizeAudio,
      generate_subtitles: generateSubtitles,
      upload: {
        upload_id: upload.id,
        upload_url: upload.url,
      },
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    if (createdUploadId && !commitAttempted) {
      await mux.video.uploads.cancel(createdUploadId).catch(() => {});
    }
    if (err instanceof HttpError) throw err;
    console.error('upload initiate error:', err);
    throw new HttpError(500, { message: 'Server error' });
  } finally {
    client.release();
  }
}
