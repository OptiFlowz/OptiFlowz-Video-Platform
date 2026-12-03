import { randomUUID } from 'node:crypto';
import Mux from '@mux/mux-node';
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { readPool, writePool } from '../../../../database/index.js';
import { HttpError } from '../../../../common/httpError.js';
import { isValidUuid } from '../../helpers/muxUploadOptions.js';
import { s3 } from '../../helpers/videoModeration.shared.js';
import { cleanupAudioTrackTempUpload } from '../../helpers/audioTrackCleanup.js';

const mux = new Mux({
  tokenId: process.env.MUX_TOKEN_ID,
  tokenSecret: process.env.MUX_TOKEN_SECRET,
});

const requestOptions = { maxRetries: 0, timeout: 15000 };

export const MAX_AUDIO_TRACK_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB
const UPLOAD_URL_TTL_SECONDS = 30 * 60; // 30 min
const MUX_FETCH_URL_TTL_SECONDS = 2 * 60 * 60; // 2 hours

const ALLOWED_AUDIO_MIME_TO_EXT = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/x-aac': 'aac',
  'audio/wav': 'wav',
  'audio/wave': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/webm': 'webm',
};

const BCP47_PATTERN = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i;
const TRACK_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function normalizeMimeType(value) {
  if (typeof value !== 'string') return '';
  return value.split(';')[0].trim().toLowerCase();
}

function validateLanguageCode(value) {
  const code = typeof value === 'string' ? value.trim() : '';
  if (!BCP47_PATTERN.test(code)) {
    throw new HttpError(400, {
      message: 'language_code must be a valid BCP-47 language tag (e.g. en, sr, en-US)',
    });
  }
  return code;
}

function validateTrackName(value) {
  if (typeof value !== 'string') {
    throw new HttpError(400, { message: 'name must be a string' });
  }
  const name = value.trim();
  if (!name || name.length > 80) {
    throw new HttpError(400, { message: 'name must be between 1 and 80 characters' });
  }
  return name;
}

function ensureUniqueAudioTrackName(tracks = [], name, excludeId) {
  const duplicate = tracks.some((track) =>
    track.type === 'audio' && track.status !== 'deleted' &&
    (excludeId === undefined || track.id !== excludeId) &&
    typeof track.name === 'string' && track.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    throw new HttpError(409, { message: 'An audio track with this name already exists on this video' });
  }
}

function isValidUploadKeyForVideo(videoId, uploadKey) {
  if (typeof uploadKey !== 'string') return false;
  const escapedVideoId = videoId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `^temp/audio-tracks/${escapedVideoId}/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.(?:mp3|m4a|aac|wav|ogg|flac|webm)$`,
    'i',
  );
  return pattern.test(uploadKey);
}

function formatAudioTrack(track, assetStatus, audioUrl = null) {
  const isPrimary = Boolean(track.primary);
  return {
    id: track.id,
    name: track.name ?? null,
    language_code: track.language_code ?? null,
    status: track.status ?? (assetStatus === 'ready' ? 'ready' : assetStatus ?? null),
    primary: isPrimary,
    can_delete: !isPrimary,
    duration: typeof track.duration === 'number' ? track.duration : null,
    max_channels: typeof track.max_channels === 'number' ? track.max_channels : null,
    max_channel_layout: track.max_channel_layout ?? null,
    audio_url: audioUrl,
  };
}

export function parseHlsAudioMediaEntries(manifestText, baseUrl) {
  if (typeof manifestText !== 'string' || !manifestText.trim()) return [];
  const entries = [];
  const attrPattern = /([A-Z0-9-]+)=("([^"\\]*(?:\\.[^"\\]*)*)"|[^,]*)/g;

  for (const rawLine of manifestText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith('#EXT-X-MEDIA:')) continue;

    const attrs = {};
    const body = line.slice('#EXT-X-MEDIA:'.length);
    for (const match of body.matchAll(attrPattern)) {
      const key = match[1];
      const value =
        match[3] !== undefined ? match[3].replace(/\\(.)/g, '$1') : match[2].trim();
      attrs[key] = value;
    }

    if (attrs.TYPE !== 'AUDIO' || !attrs.URI) continue;

    let resolvedUrl;
    try {
      resolvedUrl = new URL(attrs.URI, baseUrl).toString();
    } catch {
      continue;
    }

    entries.push({
      name: attrs.NAME ?? null,
      language: attrs.LANGUAGE ?? null,
      isDefault: attrs.DEFAULT === 'YES',
      url: resolvedUrl,
    });
  }

  return entries;
}

function matchAudioMediaUrl(track, mediaEntries, fallbackMasterUrl) {
  if (track.status !== 'ready') return null;

  const norm = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
  const trackName = norm(track.name);
  const trackLang = norm(track.language_code);

  if (trackName) {
    const nameMatches = mediaEntries.filter((entry) => norm(entry.name) === trackName);
    if (nameMatches.length === 1) return nameMatches[0].url;
    if (nameMatches.length > 1) {
      const exact =
        nameMatches.find(
          (entry) =>
            (!trackLang || norm(entry.language) === trackLang) &&
            entry.isDefault === track.primary,
        ) ||
        nameMatches.find((entry) => trackLang && norm(entry.language) === trackLang) ||
        nameMatches[0];
      return exact.url;
    }
  }

  if (track.primary) {
    const defaultEntry = mediaEntries.find((entry) => entry.isDefault);
    if (defaultEntry) return defaultEntry.url;
  }

  if (trackLang) {
    const langMatches = mediaEntries.filter((entry) => norm(entry.language) === trackLang);
    if (langMatches.length === 1) return langMatches[0].url;
  }

  // Single-audio muxed assets may omit EXT-X-MEDIA:TYPE=AUDIO; primary track plays via master URL.
  if (track.primary && mediaEntries.length === 0 && fallbackMasterUrl) {
    return fallbackMasterUrl;
  }

  return null;
}

async function buildVideoPlaybackForAudio(video) {
  if (video.mux_status !== 'ready' || !video.mux_playback_id) return null;

  const baseUrl = `https://stream.mux.com/${video.mux_playback_id}.m3u8`;
  if (video.playback_policy === 'public') {
    return {
      mux_playback_id: video.mux_playback_id,
      playback_policy: 'public',
      stream_url: baseUrl,
      token: null,
      expires_at: null,
    };
  }

  if (video.playback_policy !== 'signed' || !mux.jwtSigningKey || !mux.jwtPrivateKey) {
    return null;
  }

  const duration = Number(video.duration_seconds);
  const lifetime = Math.max(3600, (Number.isFinite(duration) ? Math.ceil(duration) : 0) + 1800);
  const expiresAt = Math.floor(Date.now() / 1000) + lifetime;
  const token = await mux.jwt.signPlaybackId(video.mux_playback_id, {
    type: 'video',
    expiration: `${lifetime}s`,
  });

  return {
    mux_playback_id: video.mux_playback_id,
    playback_policy: 'signed',
    stream_url: `${baseUrl}?token=${token}`,
    token,
    expires_at: expiresAt,
  };
}

async function fetchHlsAudioMediaEntries(streamUrl) {
  if (!streamUrl) return [];
  try {
    const response = await fetch(streamUrl, {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return [];
    const manifest = await response.text();
    return parseHlsAudioMediaEntries(manifest, response.url || streamUrl);
  } catch (error) {
    console.warn('Unable to fetch Mux HLS manifest for audio track preview URLs:', {
      message: error?.message || 'Unknown error',
    });
    return [];
  }
}

async function loadVideoAsset(videoId) {
  const { rows } = await readPool.query(
    `SELECT id, mux_status, mux_asset_id, mux_playback_id, playback_policy, duration_seconds
     FROM public.videos
     WHERE id = $1
     LIMIT 1`,
    [videoId],
  );
  const video = rows[0];
  if (!video || video.mux_status === 'deleted') {
    throw new HttpError(404, { message: 'Video not found' });
  }
  return video;
}

async function retrieveMuxAsset(assetId) {
  try {
    return await mux.video.assets.retrieve(assetId, requestOptions);
  } catch (error) {
    if (error?.status === 404) {
      throw new HttpError(404, { message: 'Mux asset not found' });
    }
    console.error('Mux retrieve asset failed:', {
      assetId,
      status: error?.status ?? null,
    });
    throw new HttpError(502, { message: 'Unable to retrieve video tracks from Mux' });
  }
}

export async function getAudioTracksInternal({ params: routeParams }) {
  const videoId = routeParams?.videoId;
  if (!isValidUuid(videoId)) {
    throw new HttpError(400, { message: 'Invalid video ID' });
  }

  const video = await loadVideoAsset(videoId);
  if (!video.mux_asset_id) {
    return {
      video_id: videoId,
      mux_asset_id: null,
      mux_status: video.mux_status || null,
      playback: null,
      tracks: [],
    };
  }

  const [asset, playback] = await Promise.all([
    retrieveMuxAsset(video.mux_asset_id),
    buildVideoPlaybackForAudio(video),
  ]);

  const rawTracks = (asset?.tracks || [])
    .filter((track) => track.type === 'audio' && track.status !== 'deleted')
    .map((track) => formatAudioTrack(track, asset?.status))
    .sort((a, b) => Number(b.primary) - Number(a.primary));

  const hasReadyAudio = rawTracks.some((track) => track.status === 'ready');
  const mediaEntries =
    playback?.stream_url && hasReadyAudio
      ? await fetchHlsAudioMediaEntries(playback.stream_url)
      : [];

  const tracks = rawTracks.map((track) => ({
    ...track,
    audio_url: matchAudioMediaUrl(track, mediaEntries, playback?.stream_url || null),
  }));

  return {
    video_id: videoId,
    mux_asset_id: video.mux_asset_id,
    mux_status: video.mux_status || asset?.status || null,
    playback,
    tracks,
  };
}

export async function createAudioTrackUploadUrlInternal({
  params: routeParams,
  body: inputBody,
}) {
  const videoId = routeParams?.videoId;
  if (!isValidUuid(videoId)) {
    throw new HttpError(400, { message: 'Invalid video ID' });
  }

  const contentType = normalizeMimeType(inputBody?.content_type);
  const ext = ALLOWED_AUDIO_MIME_TO_EXT[contentType];
  if (!ext) {
    throw new HttpError(400, {
      message: 'Unsupported audio content_type',
      allowed_content_types: Object.keys(ALLOWED_AUDIO_MIME_TO_EXT),
    });
  }

  if (inputBody?.size !== undefined) {
    const size = inputBody.size;
    if (
      typeof size !== 'number' ||
      !Number.isInteger(size) ||
      size <= 0 ||
      size > MAX_AUDIO_TRACK_SIZE_BYTES
    ) {
      throw new HttpError(400, {
        message: `size must be a positive integer up to ${MAX_AUDIO_TRACK_SIZE_BYTES} bytes`,
      });
    }
  }

  const bucket = process.env.R2_BUCKET;
  if (!bucket) {
    throw new HttpError(500, { message: 'R2 storage is not configured' });
  }

  const video = await loadVideoAsset(videoId);
  if (video.mux_status !== 'ready' || !video.mux_asset_id) {
    throw new HttpError(409, { message: 'Video must be ready before adding audio tracks' });
  }

  const uploadKey = `temp/audio-tracks/${videoId}/${randomUUID()}.${ext}`;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: bucket,
      Key: uploadKey,
      ContentType: contentType,
    }),
    { expiresIn: UPLOAD_URL_TTL_SECONDS },
  );

  return {
    video_id: videoId,
    upload_key: uploadKey,
    upload_url: uploadUrl,
    content_type: contentType,
    expires_in: UPLOAD_URL_TTL_SECONDS,
    max_size_bytes: MAX_AUDIO_TRACK_SIZE_BYTES,
  };
}

export async function addAudioTrackInternal({ params: routeParams, body: inputBody }) {
  const videoId = routeParams?.videoId;
  if (!isValidUuid(videoId)) {
    throw new HttpError(400, { message: 'Invalid video ID' });
  }

  const uploadKey = typeof inputBody?.upload_key === 'string' ? inputBody.upload_key.trim() : '';
  if (!isValidUploadKeyForVideo(videoId, uploadKey)) {
    throw new HttpError(400, { message: 'Invalid or missing upload_key for this video' });
  }

  const languageCode = validateLanguageCode(inputBody?.language_code);
  const name = inputBody?.name === undefined ? undefined : validateTrackName(inputBody.name);

  const bucket = process.env.R2_BUCKET;
  if (!bucket) {
    throw new HttpError(500, { message: 'R2 storage is not configured' });
  }

  const video = await loadVideoAsset(videoId);
  if (video.mux_status !== 'ready' || !video.mux_asset_id) {
    throw new HttpError(409, { message: 'Video must be ready before adding audio tracks' });
  }

  // Confirm the client uploaded the file to R2 and check its size.
  let head;
  try {
    head = await s3.send(
      new HeadObjectCommand({ Bucket: bucket, Key: uploadKey }),
      { abortSignal: AbortSignal.timeout(10000) },
    );
  } catch (error) {
    if (error?.$metadata?.httpStatusCode === 404 || error?.name === 'NotFound' || error?.name === 'NoSuchKey') {
      throw new HttpError(400, { message: 'Uploaded audio file was not found in storage' });
    }
    console.error('R2 HeadObject failed for audio track:', {
      videoId,
      uploadKey,
      message: error?.message || 'Unknown error',
    });
    throw new HttpError(502, { message: 'Unable to verify uploaded audio file in storage' });
  }

  const contentLength = Number(head?.ContentLength);
  if (Number.isFinite(contentLength) && (contentLength <= 0 || contentLength > MAX_AUDIO_TRACK_SIZE_BYTES)) {
    throw new HttpError(400, {
      message: `Uploaded audio file must be between 1 byte and ${MAX_AUDIO_TRACK_SIZE_BYTES} bytes`,
    });
  }

  const asset = await retrieveMuxAsset(video.mux_asset_id);
  if (asset?.status !== 'ready') {
    throw new HttpError(409, { message: 'Mux asset is not ready yet' });
  }

  if (name) ensureUniqueAudioTrackName(asset.tracks, name);

  const signedGetUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: uploadKey }),
    { expiresIn: MUX_FETCH_URL_TTL_SECONDS },
  );

  let created;
  try {
    created = await mux.video.assets.createTrack(
      video.mux_asset_id,
      {
        type: 'audio',
        url: signedGetUrl,
        language_code: languageCode,
        ...(name ? { name } : {}),
      },
      requestOptions,
    );
  } catch (error) {
    console.error('Mux create audio track failed:', {
      videoId,
      assetId: video.mux_asset_id,
      status: error?.status ?? null,
    });
    if (error?.status === 400 || error?.status === 422) {
      throw new HttpError(400, {
        message: 'Mux rejected the audio track parameters',
      });
    }
    throw new HttpError(502, { message: 'Unable to add audio track on Mux' });
  }

  if (created?.id) {
    await writePool
      .query(
        `INSERT INTO public.video_audio_track_uploads (video_id, mux_asset_id, mux_track_id, r2_key)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (mux_track_id) DO NOTHING`,
        [videoId, video.mux_asset_id, created.id, uploadKey],
      )
      .catch((error) => {
        console.warn('Failed to record temp audio track upload for cleanup:', error?.message || error);
      });
  }

  return {
    video_id: videoId,
    mux_asset_id: video.mux_asset_id,
    track: formatAudioTrack(
      {
        id: created?.id,
        name: created?.name ?? name ?? null,
        language_code: created?.language_code ?? languageCode,
        status: created?.status ?? 'preparing',
        primary: Boolean(created?.primary),
        duration: created?.duration,
        max_channels: created?.max_channels,
        max_channel_layout: created?.max_channel_layout,
      },
      'preparing',
    ),
  };
}

async function loadAudioTrack(routeParams) {
  const videoId = routeParams?.videoId;
  const trackId = typeof routeParams?.trackId === 'string' ? routeParams.trackId.trim() : '';

  if (!isValidUuid(videoId)) {
    throw new HttpError(400, { message: 'Invalid video ID' });
  }
  if (!trackId || !TRACK_ID_PATTERN.test(trackId)) {
    throw new HttpError(400, { message: 'Invalid track ID' });
  }

  const video = await loadVideoAsset(videoId);
  if (!video.mux_asset_id) {
    throw new HttpError(404, { message: 'Video has no Mux asset' });
  }

  const asset = await retrieveMuxAsset(video.mux_asset_id);
  const track = (asset?.tracks || []).find(
    (item) => item.id === trackId && item.type === 'audio' && item.status !== 'deleted',
  );
  if (!track) {
    throw new HttpError(404, { message: 'Audio track not found' });
  }
  return { videoId, trackId, video, asset, track };
}

export async function updateAudioTrackInternal({ params, body }) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      !Object.keys(body).length || Object.keys(body).some((key) => !['name', 'language_code'].includes(key))) {
    throw new HttpError(400, { message: 'Provide name, language_code, or both. No other fields are supported.' });
  }
  const changes = {};
  if (Object.hasOwn(body, 'name')) changes.name = validateTrackName(body.name);
  if (Object.hasOwn(body, 'language_code')) changes.language_code = validateLanguageCode(body.language_code);

  const { videoId, trackId, video, asset } = await loadAudioTrack(params);
  if (changes.name) ensureUniqueAudioTrackName(asset.tracks, changes.name, trackId);

  const assetId = video.mux_asset_id;
  let updated;
  try {
    // The installed Mux SDK exposes this endpoint through its generic PATCH method.
    const response = await mux.patch(`/video/v1/assets/${assetId}/tracks/${trackId}`, {
      ...requestOptions,
      body: changes,
    });
    updated = response.data;
  } catch (error) {
    if (error?.status === 404) throw new HttpError(404, { message: 'Audio track not found' });
    if (error?.status === 409) throw new HttpError(409, { message: 'Audio track update conflicts with the current asset' });
    if (error?.status === 400 || error?.status === 422) {
      throw new HttpError(400, { message: 'Mux rejected the audio track parameters' });
    }
    console.error('Mux update audio track failed:', { videoId, assetId, trackId, status: error?.status });
    throw new HttpError(502, { message: 'Unable to update audio track on Mux' });
  }

  return { video_id: videoId, mux_asset_id: assetId, track: formatAudioTrack(updated, asset.status) };
}

export async function deleteAudioTrackInternal({ params }) {
  const { videoId, trackId, video, track } = await loadAudioTrack(params);
  if (track.primary === true) {
    throw new HttpError(409, {
      message: 'The primary audio track cannot be deleted. Replace the video file to change the primary audio.',
    });
  }

  try {
    await mux.video.assets.deleteTrack(video.mux_asset_id, trackId, requestOptions);
  } catch (error) {
    if (error?.status !== 404) {
      console.error('Mux delete audio track failed:', {
        videoId,
        assetId: video.mux_asset_id,
        trackId,
        status: error?.status ?? null,
      });
      throw new HttpError(502, { message: 'Unable to delete audio track from Mux' });
    }
  }

  await cleanupAudioTrackTempUpload(trackId);

  return {
    success: true,
    video_id: videoId,
    mux_asset_id: video.mux_asset_id,
    deleted_track_id: trackId,
    message: 'Audio track deleted',
  };
}
