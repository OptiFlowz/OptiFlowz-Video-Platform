import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, beforeEach, mock, test } from 'node:test';

const prevEnv = {
  R2_BUCKET: process.env.R2_BUCKET,
  MUX_WEBHOOK_SECRET: process.env.MUX_WEBHOOK_SECRET,
};
process.env.R2_BUCKET = 'test-bucket';
process.env.MUX_WEBHOOK_SECRET = 'audio-track-webhook-secret';
after(() => {
  for (const [k, v] of Object.entries(prevEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const videoId = '11111111-1111-4111-8111-111111111111';
const otherVideoId = '22222222-2222-4222-8222-222222222222';
const assetId = 'mux-asset-audio-1';

let state;
let muxCalls;
let r2Calls;
let reconcileCalls;
let headResult;

function resetState() {
  muxCalls = [];
  r2Calls = [];
  reconcileCalls = [];
  headResult = { ContentLength: 1024 * 1024 };
  state = {
    videos: new Map([
      [
        videoId,
        {
          id: videoId,
          mux_status: 'ready',
          mux_asset_id: assetId,
          mux_playback_id: 'pb-audio-1',
          playback_policy: 'signed',
          duration_seconds: 120,
        },
      ],
    ]),
    asset: {
      id: assetId,
      status: 'ready',
      tracks: [
        { id: 'vid-track-1', type: 'video', max_width: 1920, max_height: 1080 },
        { id: 'sub-track-1', type: 'text', text_type: 'subtitles', language_code: 'en', name: 'English', status: 'ready' },
        { id: 'aud-alt-1', type: 'audio', language_code: 'de', name: 'German', status: 'ready', primary: false, duration: 120.5, max_channels: 2, max_channel_layout: 'stereo' },
        { id: 'aud-primary', type: 'audio', language_code: 'en', name: 'English', primary: true, duration: 120.5, max_channels: 2, max_channel_layout: 'stereo' },
        { id: 'aud-deleted', type: 'audio', language_code: 'fr', name: 'French', status: 'deleted', primary: false },
      ],
    },
    tempUploads: new Map(),
  };
}

async function runSql(sql, params = []) {
  const q = sql.trim().replace(/\s+/g, ' ');

  if (q.startsWith('SELECT id, mux_status, mux_asset_id')) {
    const v = state.videos.get(params[0]);
    return { rows: v ? [{ ...v }] : [], rowCount: v ? 1 : 0 };
  }

  if (q.startsWith('INSERT INTO public.video_audio_track_uploads')) {
    const [vId, aId, tId, r2Key] = params;
    if (!state.tempUploads.has(tId)) {
      state.tempUploads.set(tId, {
        id: crypto.randomUUID(),
        video_id: vId,
        mux_asset_id: aId,
        mux_track_id: tId,
        r2_key: r2Key,
        deleted_at: null,
      });
    }
    return { rows: [], rowCount: 1 };
  }

  if (q.startsWith('SELECT id, r2_key FROM public.video_audio_track_uploads WHERE mux_track_id = $1')) {
    const rec = state.tempUploads.get(params[0]);
    if (rec && !rec.deleted_at) return { rows: [{ id: rec.id, r2_key: rec.r2_key }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  }

  if (q.startsWith('UPDATE public.video_audio_track_uploads SET deleted_at = NOW() WHERE id = $1')) {
    for (const rec of state.tempUploads.values()) {
      if (rec.id === params[0] && !rec.deleted_at) {
        rec.deleted_at = new Date().toISOString();
      }
    }
    return { rows: [], rowCount: 1 };
  }

  if (q.startsWith('UPDATE public.video_audio_track_uploads SET deleted_at = COALESCE(deleted_at, NOW()) WHERE r2_key = $1')) {
    for (const rec of state.tempUploads.values()) {
      if (rec.r2_key === params[0] && !rec.deleted_at) {
        rec.deleted_at = new Date().toISOString();
      }
    }
    return { rows: [], rowCount: 1 };
  }

  if (q.startsWith('SELECT id, r2_key FROM public.video_audio_track_uploads WHERE deleted_at IS NULL AND created_at <')) {
    return { rows: [], rowCount: 0 };
  }

  if (q.includes('FROM public.live_streams')) {
    return { rows: [], rowCount: 0 };
  }

  throw new Error(`Unhandled SQL in audio track test mock: ${q}`);
}

mock.module(new URL('../src/database/index.js', import.meta.url).href, {
  namedExports: {
    readPool: { query: runSql },
    writePool: {
      query: runSql,
      async connect() {
        return { query: runSql, release() {} };
      },
    },
  },
});

mock.module(new URL('../src/modules/videos/helpers/videoModeration.shared.js', import.meta.url).href, {
  namedExports: {
    s3: {
      async send(command) {
        const name = command.constructor.name;
        r2Calls.push([name, command.input]);
        if (name === 'HeadObjectCommand') {
          if (headResult instanceof Error) throw headResult;
          return headResult;
        }
        return {};
      },
    },
  },
});

mock.module('@aws-sdk/s3-request-presigner', {
  namedExports: {
    async getSignedUrl(_client, command, options) {
      const name = command.constructor.name;
      r2Calls.push([`sign:${name}`, command.input, options]);
      return `https://signed.r2.test/${name}/${command.input.Key}`;
    },
  },
});

mock.module(new URL('../src/modules/video-indexing/mux-source.service.js', import.meta.url).href, {
  namedExports: {
    async reconcileTracks(...args) {
      reconcileCalls.push(args);
    },
  },
});

mock.module('@mux/mux-node', {
  defaultExport: class {
    jwtSigningKey = 'test-signing-key';
    jwtPrivateKey = 'test-private-key';
    jwt = {
      async signPlaybackId(playbackId, opts) {
        muxCalls.push(['jwt.signPlaybackId', playbackId, opts]);
        return `signed-jwt-${playbackId}`;
      },
    };
    async patch(path, { body }) {
      muxCalls.push(['patch', path, body]);
      if (state.patchError) throw state.patchError;
      const track = state.asset.tracks.find((item) => item.id === path.split('/').pop());
      return { data: Object.assign(track, body) };
    }
    video = {
      assets: {
        async retrieve(id) {
          muxCalls.push(['assets.retrieve', id]);
          return structuredClone(state.asset);
        },
        async createTrack(id, body) {
          muxCalls.push(['assets.createTrack', id, body]);
          const track = {
            id: 'aud-new-1',
            type: 'audio',
            language_code: body.language_code,
            name: body.name || body.language_code,
            status: 'preparing',
            primary: false,
          };
          state.asset.tracks.push(track);
          return track;
        },
        async deleteTrack(id, trackId) {
          muxCalls.push(['assets.deleteTrack', id, trackId]);
          state.asset.tracks = state.asset.tracks.filter((t) => t.id !== trackId);
        },
      },
    };
  },
});

const {
  getAudioTracksInternal,
  createAudioTrackUploadUrlInternal,
  addAudioTrackInternal,
  updateAudioTrackInternal,
  deleteAudioTrackInternal,
  parseHlsAudioMediaEntries,
} = await import('../src/modules/videos/video-moderation/handlers/audioTracks.js');
const { muxWebhookInternal } = await import(
  '../src/modules/videos/video/handlers/muxWebhook.js'
);
const { cleanupTempAudioTracks } = await import(
  '../src/modules/videos/workers/cleanupTempAudioTracks.js'
);

function signed(event) {
  const body = Buffer.from(JSON.stringify(event));
  const timestamp = Math.floor(Date.now() / 1000);
  const hash = crypto
    .createHmac('sha256', process.env.MUX_WEBHOOK_SECRET)
    .update(`${timestamp}.`)
    .update(body)
    .digest('hex');
  return { body, headers: { 'mux-signature': `t=${timestamp},v1=${hash}` } };
}

beforeEach(() => {
  resetState();
});

test('getAudioTracks returns only non-deleted audio tracks with primary sorted first, signed playback, and per-track audio_url', async (t) => {
  const manifest = [
    '#EXTM3U',
    '#EXT-X-VERSION:6',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="audio/en/rendition.m3u8?token=signed-jwt-pb-audio-1"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="German",LANGUAGE="de",DEFAULT=NO,AUTOSELECT=YES,URI="https://cdn.mux.test/audio/de/rendition.m3u8?token=signed-jwt-pb-audio-1"',
    '#EXT-X-STREAM-INF:BANDWIDTH=2000000,AUDIO="audio"',
    'video/1080p.m3u8?token=signed-jwt-pb-audio-1',
  ].join('\n');

  state.asset.tracks.push({
    id: 'aud-prep',
    type: 'audio',
    language_code: 'es',
    name: 'Spanish',
    status: 'preparing',
    primary: false,
  });

  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'https://stream.mux.com/pb-audio-1.m3u8?token=signed-jwt-pb-audio-1');
    return {
      ok: true,
      url: 'https://manifest.mux.test/pb-audio-1.m3u8?token=signed-jwt-pb-audio-1',
      async text() {
        return manifest;
      },
    };
  });

  const res = await getAudioTracksInternal({ params: { videoId } });
  assert.equal(res.video_id, videoId);
  assert.equal(res.mux_asset_id, assetId);
  assert.equal(res.playback.mux_playback_id, 'pb-audio-1');
  assert.equal(res.playback.playback_policy, 'signed');
  assert.equal(
    res.playback.stream_url,
    'https://stream.mux.com/pb-audio-1.m3u8?token=signed-jwt-pb-audio-1',
  );
  assert.equal(res.playback.token, 'signed-jwt-pb-audio-1');
  assert.ok(Number.isInteger(res.playback.expires_at));

  assert.equal(res.tracks.length, 3);
  assert.deepEqual(res.tracks[0], {
    id: 'aud-primary',
    name: 'English',
    language_code: 'en',
    status: 'ready',
    primary: true,
    can_delete: false,
    duration: 120.5,
    max_channels: 2,
    max_channel_layout: 'stereo',
    audio_url: 'https://manifest.mux.test/audio/en/rendition.m3u8?token=signed-jwt-pb-audio-1',
  });
  assert.equal(res.tracks[1].id, 'aud-alt-1');
  assert.equal(res.tracks[1].can_delete, true);
  assert.equal(
    res.tracks[1].audio_url,
    'https://cdn.mux.test/audio/de/rendition.m3u8?token=signed-jwt-pb-audio-1',
  );
  // Preparing track does not receive an audio_url
  assert.equal(res.tracks[2].id, 'aud-prep');
  assert.equal(res.tracks[2].audio_url, null);

  // Public single-audio muxed manifest (no EXT-X-MEDIA:TYPE=AUDIO) falls back to master URL for primary
  state.videos.get(videoId).playback_policy = 'public';
  state.asset.tracks = [
    { id: 'aud-primary', type: 'audio', language_code: 'en', name: 'English', primary: true },
  ];
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    url: 'https://stream.mux.com/pb-audio-1.m3u8',
    async text() {
      return '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\nvideo.m3u8\n';
    },
  }));
  const publicRes = await getAudioTracksInternal({ params: { videoId } });
  assert.equal(publicRes.playback.token, null);
  assert.equal(publicRes.playback.stream_url, 'https://stream.mux.com/pb-audio-1.m3u8');
  assert.equal(publicRes.tracks[0].audio_url, 'https://stream.mux.com/pb-audio-1.m3u8');

  // Video without asset yet returns empty list and null playback
  state.videos.set(videoId, { id: videoId, mux_status: 'preparing', mux_asset_id: null });
  const emptyRes = await getAudioTracksInternal({ params: { videoId } });
  assert.deepEqual(emptyRes.tracks, []);
  assert.equal(emptyRes.playback, null);
  assert.deepEqual(parseHlsAudioMediaEntries('', 'https://stream.mux.com/x.m3u8'), []);
});

test('createAudioTrackUploadUrl validates MIME type, size, and ready state, then returns presigned PUT URL', async () => {
  const res = await createAudioTrackUploadUrlInternal({
    params: { videoId },
    body: { content_type: 'audio/mpeg', size: 1024 * 500 },
  });
  assert.match(
    res.upload_key,
    new RegExp(`^temp/audio-tracks/${videoId}/[0-9a-f-]{36}\\.mp3$`),
  );
  assert.ok(res.upload_url.startsWith('https://signed.r2.test/PutObjectCommand/'));
  assert.equal(res.content_type, 'audio/mpeg');

  // Unsupported MIME type rejected
  await assert.rejects(
    createAudioTrackUploadUrlInternal({
      params: { videoId },
      body: { content_type: 'video/mp4' },
    }),
    { status: 400 },
  );

  // Oversized file rejected
  await assert.rejects(
    createAudioTrackUploadUrlInternal({
      params: { videoId },
      body: { content_type: 'audio/wav', size: 600 * 1024 * 1024 },
    }),
    { status: 400 },
  );

  // Non-ready video rejected
  state.videos.get(videoId).mux_status = 'preparing';
  await assert.rejects(
    createAudioTrackUploadUrlInternal({
      params: { videoId },
      body: { content_type: 'audio/mp4' },
    }),
    { status: 409 },
  );
});

test('addAudioTrack validates ownership, R2 presence, duplicate names, creates Mux audio track, and webhook cleans up temp R2 file', async () => {
  const upload = await createAudioTrackUploadUrlInternal({
    params: { videoId },
    body: { content_type: 'audio/mp4' },
  });

  // Upload key for another video is rejected
  await assert.rejects(
    addAudioTrackInternal({
      params: { videoId },
      body: {
        upload_key: `temp/audio-tracks/${otherVideoId}/${crypto.randomUUID()}.m4a`,
        language_code: 'sr',
        name: 'Serbian',
      },
    }),
    { status: 400 },
  );

  // Duplicate audio track name rejected (case-insensitive)
  await assert.rejects(
    addAudioTrackInternal({
      params: { videoId },
      body: { upload_key: upload.upload_key, language_code: 'de', name: 'german' },
    }),
    { status: 409 },
  );

  // Missing object in R2 rejected
  headResult = Object.assign(new Error('Not Found'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
  await assert.rejects(
    addAudioTrackInternal({
      params: { videoId },
      body: { upload_key: upload.upload_key, language_code: 'sr', name: 'Serbian' },
    }),
    { status: 400 },
  );

  // Happy path
  headResult = { ContentLength: 2 * 1024 * 1024 };
  const added = await addAudioTrackInternal({
    params: { videoId },
    body: { upload_key: upload.upload_key, language_code: 'sr', name: 'Serbian' },
  });
  assert.equal(added.track.id, 'aud-new-1');
  assert.equal(added.track.language_code, 'sr');
  assert.equal(added.track.name, 'Serbian');
  assert.equal(added.track.status, 'preparing');
  assert.equal(added.track.can_delete, true);

  const createCall = muxCalls.find(([op]) => op === 'assets.createTrack');
  assert.equal(createCall[1], assetId);
  assert.equal(createCall[2].type, 'audio');
  assert.equal(createCall[2].language_code, 'sr');
  assert.equal(createCall[2].name, 'Serbian');
  assert.ok(createCall[2].url.startsWith('https://signed.r2.test/GetObjectCommand/'));
  assert.equal(state.tempUploads.get('aud-new-1').deleted_at, null);

  // Webhook video.asset.track.ready for audio deletes temp R2 file and skips subtitle reconciliation
  await muxWebhookInternal(
    signed({
      type: 'video.asset.track.ready',
      data: { id: 'aud-new-1', asset_id: assetId, type: 'audio', status: 'ready' },
    }),
  );
  assert.ok(state.tempUploads.get('aud-new-1').deleted_at);
  assert.ok(
    r2Calls.some(([op, input]) => op === 'DeleteObjectCommand' && input.Key === upload.upload_key),
  );
  assert.deepEqual(reconcileCalls, []);
});

test('PATCH sends only the supplied audio metadata and returns the updated track', async () => {
  const params = { videoId, trackId: 'aud-primary' };
  const path = `/video/v1/assets/${assetId}/tracks/aud-primary`;
  for (const [body, expectedPatch, name, lang] of [
    [{ name: ' English ' }, { name: 'English' }, 'English', 'en'],
    [{ language_code: ' en-US ' }, { language_code: 'en-US' }, 'English', 'en-US'],
    [{ name: 'Srpski', language_code: 'sr' }, { name: 'Srpski', language_code: 'sr' }, 'Srpski', 'sr'],
  ]) {
    const result = await updateAudioTrackInternal({ params, body });
    assert.deepEqual(muxCalls.at(-1), ['patch', path, expectedPatch]);
    assert.equal(result.video_id, videoId);
    assert.equal(result.mux_asset_id, assetId);
    assert.equal(result.track.id, params.trackId);
    assert.equal(result.track.name, name);
    assert.equal(result.track.language_code, lang);
    assert.equal(result.track.can_delete, false);
  }
});

test('PATCH rejects empty, unsupported and invalid metadata before calling Mux', async () => {
  const params = { videoId, trackId: 'aud-alt-1' };
  for (const body of [undefined, null, [], {}, { name: '   ' }, { name: 'x'.repeat(81) },
    { name: 42 }, { language_code: null }, { language_code: 'en_US' },
    { name: 'German', primary: true }]) {
    await assert.rejects(updateAudioTrackInternal({ params, body }), { status: 400 });
  }
  assert.deepEqual(muxCalls, []);
});

test('PATCH only changes an existing audio track on the requested video and checks name conflicts', async () => {
  const body = { name: ' eNgLiSh ' };
  for (const [id, trackId, status] of [
    [videoId, 'aud-alt-1', 409], [videoId, 'missing', 404], [videoId, 'sub-track-1', 404],
    [videoId, 'vid-track-1', 404], [videoId, 'aud-deleted', 404], [otherVideoId, 'aud-alt-1', 404],
    ['invalid', 'aud-alt-1', 400], [videoId, '../bad', 400],
  ]) {
    await assert.rejects(updateAudioTrackInternal({ params: { videoId: id, trackId }, body }), { status });
  }
  assert.ok(muxCalls.every(([op]) => op === 'assets.retrieve'));
});

test('PATCH translates Mux update errors', async () => {
  for (const [upstream, status] of [[422, 400], [404, 404], [409, 409], [503, 502]]) {
    state.patchError = Object.assign(new Error('Mux error'), { status: upstream });
    await assert.rejects(updateAudioTrackInternal({
      params: { videoId, trackId: 'aud-alt-1' }, body: { name: 'Deutsch' },
    }), { status });
  }
});

test('deleteAudioTrack blocks primary audio deletion and deletes alternate audio tracks', async () => {
  // Primary audio cannot be deleted
  await assert.rejects(
    deleteAudioTrackInternal({ params: { videoId, trackId: 'aud-primary' } }),
    { status: 409 },
  );

  // Non-audio or missing track returns 404
  await assert.rejects(
    deleteAudioTrackInternal({ params: { videoId, trackId: 'sub-track-1' } }),
    { status: 404 },
  );
  await assert.rejects(
    deleteAudioTrackInternal({ params: { videoId, trackId: 'missing-track' } }),
    { status: 404 },
  );

  // Alternate audio track deletion succeeds
  const deleted = await deleteAudioTrackInternal({
    params: { videoId, trackId: 'aud-alt-1' },
  });
  assert.equal(deleted.success, true);
  assert.equal(deleted.deleted_track_id, 'aud-alt-1');
  assert.ok(
    muxCalls.some(([op, aId, tId]) => op === 'assets.deleteTrack' && aId === assetId && tId === 'aud-alt-1'),
  );
});

test('cleanupTempAudioTracks worker deletes abandoned R2 files older than 24h and keeps recent ones', async () => {
  const now = Date.UTC(2026, 11, 2, 12, 0, 0);
  const oldKey = `temp/audio-tracks/${videoId}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.mp3`;
  const freshKey = `temp/audio-tracks/${videoId}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.mp3`;
  const deletedKeys = [];

  state.tempUploads.set('aud-stale', {
    id: crypto.randomUUID(),
    video_id: videoId,
    mux_asset_id: assetId,
    mux_track_id: 'aud-stale',
    r2_key: oldKey,
    deleted_at: null,
  });

  const mockS3 = {
    async send(command) {
      if (command.constructor.name === 'ListObjectsV2Command') {
        assert.equal(command.input.Prefix, 'temp/audio-tracks/');
        return {
          IsTruncated: false,
          Contents: [
            { Key: oldKey, LastModified: new Date(now - 25 * 60 * 60 * 1000) },
            { Key: freshKey, LastModified: new Date(now - 2 * 60 * 60 * 1000) },
          ],
        };
      }
      if (command.constructor.name === 'DeleteObjectCommand') {
        deletedKeys.push(command.input.Key);
        return {};
      }
      throw new Error(`Unexpected command ${command.constructor.name}`);
    },
  };

  const result = await cleanupTempAudioTracks({
    now,
    maxAgeHours: 24,
    logger: { log() {} },
    s3Client: mockS3,
    bucket: 'test-bucket',
  });

  assert.equal(result.scanned, 2);
  assert.equal(result.expired, 1);
  assert.equal(result.deleted, 1);
  assert.equal(result.failed, 0);
  assert.equal(result.nextCursor, null);
  assert.equal(result.runAgainImmediately, false);
  assert.deepEqual(deletedKeys, [oldKey]);
  assert.ok(state.tempUploads.get('aud-stale').deleted_at);
});
