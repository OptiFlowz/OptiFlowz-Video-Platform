import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, beforeEach, mock, test } from 'node:test';

const previousSecret = process.env.MUX_WEBHOOK_SECRET;
process.env.MUX_WEBHOOK_SECRET = 'replacement-webhook-secret';
after(() => {
  if (previousSecret === undefined) delete process.env.MUX_WEBHOOK_SECRET;
  else process.env.MUX_WEBHOOK_SECRET = previousSecret;
});

const userId = '11111111-1111-4111-8111-111111111111';
const videoId = '22222222-2222-4222-8222-222222222222';

let state;
let muxCalls;
let muxFailures;
let reconcileCalls;
let overviewCalls;
let uploadSeq;

function resetState() {
  uploadSeq = 0;
  muxCalls = [];
  muxFailures = {};
  reconcileCalls = [];
  overviewCalls = [];
  state = {
    videos: new Map([
      [
        videoId,
        {
          id: videoId,
          title: 'Original Video',
          uploaded_by: userId,
          playback_policy: 'signed',
          mux_status: 'ready',
          mux_upload_id: 'old-upload-1',
          mux_asset_id: 'old-asset-1',
          mux_playback_id: 'old-playback-1',
          mux_playback_id_pending_deletion: 'stale-pb',
          duration_seconds: 120,
          thumbnail_url: 'https://image.mux.com/old-playback-1/thumbnail.jpg?time=0',
          mux_thumbnail_time: 100,
          chapters: [{ title: 'Intro', startTime: 0 }],
          live_stream_id: null,
          mux_recording_completed_at: null,
        },
      ],
    ]),
    replacements: new Map(),
    watchProgress: [
      { video_id: videoId, user_id: userId, progress_seconds: 95, percentage_watched: 79.17 },
    ],
    liveStreams: new Map(),
  };
}

function failIfConfigured(op, id) {
  const status = muxFailures[`${op}:${id}`] ?? muxFailures[op];
  if (status) {
    throw Object.assign(new Error(`Mux ${op} failed`), { status });
  }
}

async function runSql(sql, params = []) {
  const q = sql.trim().replace(/\s+/g, ' ');

  if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK') {
    return { rows: [], rowCount: 0 };
  }

  // initiateUpload: INSERT INTO public.videos
  if (q.startsWith('INSERT INTO public.videos')) {
    const newId = '33333333-3333-4333-8333-333333333333';
    state.videos.set(newId, {
      id: newId,
      title: params[0],
      uploaded_by: params[1],
      playback_policy: params[2],
      mux_status: 'preparing',
      mux_upload_id: null,
      mux_asset_id: null,
      mux_playback_id: null,
    });
    return { rows: [{ id: newId }], rowCount: 1 };
  }

  if (q.startsWith('UPDATE public.videos SET mux_upload_id = $1 WHERE id = $2')) {
    const v = state.videos.get(params[1]);
    if (v) v.mux_upload_id = params[0];
    return { rows: [], rowCount: v ? 1 : 0 };
  }

  // SELECT video by id
  if (
    q.startsWith('SELECT id, title, playback_policy') ||
    q.startsWith('SELECT id, mux_status FROM public.videos WHERE id = $1') ||
    q.startsWith('SELECT id, mux_asset_id, mux_playback_id, mux_status, playback_policy')
  ) {
    const v = state.videos.get(params[0]);
    return { rows: v ? [{ ...v }] : [], rowCount: v ? 1 : 0 };
  }

  // SELECT live_streams lock
  if (q.startsWith('SELECT ls.* FROM public.live_streams') || q.startsWith('SELECT id FROM public.live_streams')) {
    const ls = state.liveStreams.get(params[0]);
    return { rows: ls ? [{ ...ls }] : [], rowCount: ls ? 1 : 0 };
  }

  if (q.startsWith('UPDATE public.live_streams SET mux_deleted_asset_ids')) {
    const ls = state.liveStreams.get(params[0]);
    if (ls && !ls.mux_deleted_asset_ids.includes(params[1])) {
      ls.mux_deleted_asset_ids.push(params[1]);
    }
    return { rows: [], rowCount: ls ? 1 : 0 };
  }

  // Active replacement lookup by video_id
  if (
    q.includes('FROM public.video_replacements') &&
    q.includes("WHERE video_id = $1 AND status IN ('waiting', 'preparing')")
  ) {
    const found = [...state.replacements.values()].find(
      (r) => r.video_id === params[0] && ['waiting', 'preparing'].includes(r.status),
    );
    return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
  }

  // Latest replacement lookup by video_id
  if (
    q.includes('FROM public.video_replacements') &&
    q.includes('WHERE video_id = $1 ORDER BY')
  ) {
    const isActive = (r) => ['waiting', 'preparing'].includes(r.status) ? 1 : 0;
    const matches = [...state.replacements.values()]
      .filter((r) => r.video_id === params[0])
      .sort((a, b) => isActive(b) - isActive(a) || b.created_at - a.created_at);
    return { rows: matches.length ? [{ ...matches[0] }] : [], rowCount: matches.length ? 1 : 0 };
  }

  // Pre-lookup with join for asset.ready
  if (q.startsWith('SELECT r.id, r.video_id, v.live_stream_id FROM public.video_replacements r')) {
    const r = state.replacements.get(params[0]);
    if (!r) return { rows: [], rowCount: 0 };
    const v = state.videos.get(r.video_id);
    return {
      rows: [{ id: r.id, video_id: r.video_id, live_stream_id: v?.live_stream_id ?? null }],
      rowCount: 1,
    };
  }

  // Replacement lookup by id
  if (
    q.includes('FROM public.video_replacements') &&
    q.includes('WHERE id = $1')
  ) {
    const r = state.replacements.get(params[0]);
    return { rows: r ? [{ ...r }] : [], rowCount: r ? 1 : 0 };
  }

  // Replacement lookup by mux_upload_id
  if (
    q.includes('FROM public.video_replacements') &&
    q.includes('WHERE mux_upload_id = $1')
  ) {
    const r = [...state.replacements.values()].find((item) => item.mux_upload_id === params[0]);
    return { rows: r ? [{ ...r }] : [], rowCount: r ? 1 : 0 };
  }

  // Pending cleanup query
  if (
    q.includes('FROM public.video_replacements') &&
    q.includes('WHERE previous_mux_asset_id IS NOT NULL AND previous_asset_deleted_at IS NULL')
  ) {
    const rows = [...state.replacements.values()]
      .filter((r) => r.previous_mux_asset_id && !r.previous_asset_deleted_at)
      .slice(0, params[0]);
    return { rows: rows.map((r) => ({ ...r })), rowCount: rows.length };
  }

  // INSERT INTO public.video_replacements
  if (q.startsWith('INSERT INTO public.video_replacements')) {
    const row = {
      id: params[0],
      video_id: params[1],
      initiated_by: params[2],
      mux_upload_id: params[3],
      mux_asset_id: null,
      status: 'waiting',
      previous_mux_asset_id: null,
      previous_asset_deleted_at: null,
      normalize_audio: params[4],
      generate_subtitles: params[5],
      subtitle_language_code: params[6],
      subtitle_language_name: params[7],
      reset_chapters: params[8],
      reset_watch_progress: params[9],
      error_message: null,
      created_at: Date.now() + uploadSeq,
      updated_at: Date.now() + uploadSeq,
      completed_at: null,
    };
    state.replacements.set(row.id, row);
    return { rows: [row], rowCount: 1 };
  }

  // UPDATE public.video_replacements: mark cancelled
  if (q.startsWith("UPDATE public.video_replacements SET status = 'cancelled'")) {
    const r = state.replacements.get(params[0]);
    if (r && (!q.includes("status = 'waiting'") || r.status === 'waiting')) {
      r.status = 'cancelled';
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  // UPDATE public.video_replacements: preparing
  if (q.startsWith("UPDATE public.video_replacements SET status = 'preparing'")) {
    const r = state.replacements.get(params[0]);
    if (r && r.status === 'waiting') {
      r.status = 'preparing';
      r.mux_asset_id = r.mux_asset_id || params[1];
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  // UPDATE public.video_replacements: errored
  if (q.startsWith("UPDATE public.video_replacements SET status = 'errored'")) {
    const r = state.replacements.get(params[0]);
    if (r && ['waiting', 'preparing'].includes(r.status)) {
      r.status = 'errored';
      if (params.length === 3) {
        r.mux_asset_id = r.mux_asset_id || params[1];
        r.error_message = params[2];
      } else {
        r.error_message = params[1];
      }
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  // UPDATE public.video_replacements: timed_out
  if (q.startsWith("UPDATE public.video_replacements SET status = 'timed_out'")) {
    const r = state.replacements.get(params[0]);
    if (r && r.status === 'waiting') {
      r.status = 'timed_out';
      r.error_message = r.error_message || 'Upload timed out before a file was received';
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  // UPDATE public.video_replacements: completed
  if (q.startsWith("UPDATE public.video_replacements SET status = 'completed'")) {
    const r = state.replacements.get(params[0]);
    if (r) {
      r.status = 'completed';
      r.mux_asset_id = params[1];
      r.previous_mux_asset_id = params[2];
      r.previous_asset_deleted_at = params[2] ? null : new Date().toISOString();
      r.error_message = null;
      r.completed_at = new Date().toISOString();
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  // UPDATE public.video_replacements: store orphan asset id
  if (q.startsWith('UPDATE public.video_replacements SET mux_asset_id = COALESCE(mux_asset_id, $2)')) {
    const r = state.replacements.get(params[0]);
    if (r) r.mux_asset_id = r.mux_asset_id || params[1];
    return { rows: [], rowCount: r ? 1 : 0 };
  }

  // UPDATE public.video_replacements: mark previous_asset_deleted_at by previous_mux_asset_id
  if (
    q.startsWith('UPDATE public.video_replacements SET previous_asset_deleted_at') &&
    q.includes('WHERE previous_mux_asset_id = $1')
  ) {
    const matched = [];
    for (const r of state.replacements.values()) {
      if (r.previous_mux_asset_id === params[0]) {
        r.previous_asset_deleted_at = r.previous_asset_deleted_at || new Date().toISOString();
        matched.push({ id: r.id });
      }
    }
    return { rows: matched, rowCount: matched.length };
  }

  // UPDATE public.video_replacements: mark previous_asset_deleted_at by id
  if (
    q.startsWith('UPDATE public.video_replacements SET previous_asset_deleted_at') &&
    q.includes('WHERE id = $1')
  ) {
    const r = state.replacements.get(params[0]);
    if (r) {
      r.previous_asset_deleted_at = r.previous_asset_deleted_at || new Date().toISOString();
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  // UPDATE public.videos swap on replacement ready
  if (q.startsWith("UPDATE public.videos SET mux_status = 'ready', mux_upload_id = COALESCE($2")) {
    const v = state.videos.get(params[0]);
    if (v) {
      v.mux_status = 'ready';
      v.mux_upload_id = params[1] || v.mux_upload_id;
      v.mux_asset_id = params[2];
      v.mux_playback_id = params[3];
      v.mux_playback_id_pending_deletion = null;
      v.duration_seconds = params[4];
      v.thumbnail_url = params[5];
      v.mux_thumbnail_time = params[6];
      if (params[7]) v.chapters = null;
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  // watch_progress reset / clamp
  if (q.startsWith('DELETE FROM public.watch_progress WHERE video_id = $1')) {
    state.watchProgress = state.watchProgress.filter((w) => w.video_id !== params[0]);
    return { rows: [], rowCount: 1 };
  }

  if (q.startsWith('UPDATE public.watch_progress SET progress_seconds = $2')) {
    for (const w of state.watchProgress) {
      if (w.video_id === params[0] && w.progress_seconds > params[1]) {
        w.progress_seconds = params[1];
        w.percentage_watched = 100;
      }
    }
    return { rows: [], rowCount: 1 };
  }

  // DELETE FROM public.videos
  if (q.startsWith('DELETE FROM public.videos WHERE mux_asset_id=$1')) {
    for (const [id, v] of state.videos.entries()) {
      if (v.mux_asset_id === params[0] || (id === params[1] && v.mux_asset_id == null)) {
        state.videos.delete(id);
      }
    }
    return { rows: [], rowCount: 1 };
  }

  throw new Error(`Unhandled SQL in mock: ${q}`);
}

const dbClient = {
  query: runSql,
  release() {},
};

mock.module(new URL('../src/database/index.js', import.meta.url).href, {
  namedExports: {
    readPool: { query: runSql },
    writePool: { query: runSql, async connect() { return dbClient; } },
  },
});

mock.module(new URL('../src/modules/video-indexing/indexing.service.js', import.meta.url).href, {
  namedExports: {
    async scheduleOverview(_client, id) {
      overviewCalls.push(id);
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
    video = {
      uploads: {
        async create(payload) {
          muxCalls.push(['uploads.create', payload]);
          failIfConfigured('uploads.create', '');
          uploadSeq += 1;
          return {
            id: `mux-upload-${uploadSeq}`,
            url: `https://storage.googleapis.com/mux-upload-${uploadSeq}`,
          };
        },
        async cancel(id) {
          muxCalls.push(['uploads.cancel', id]);
          failIfConfigured('uploads.cancel', id);
          return { id, status: 'cancelled' };
        },
      },
      assets: {
        async retrieve(id) {
          muxCalls.push(['assets.retrieve', id]);
          failIfConfigured('assets.retrieve', id);
          return { id, playback_ids: [{ id: 'wrong-policy-pb', policy: 'public' }] };
        },
        async createPlaybackId(id, body) {
          muxCalls.push(['assets.createPlaybackId', id, body]);
          failIfConfigured('assets.createPlaybackId', id);
          return { id: `created-${body.policy}-pb`, policy: body.policy };
        },
        async deletePlaybackId(id, playbackId) {
          muxCalls.push(['assets.deletePlaybackId', id, playbackId]);
          failIfConfigured('assets.deletePlaybackId', playbackId);
        },
        async delete(id) {
          muxCalls.push(['assets.delete', id]);
          failIfConfigured('assets.delete', id);
        },
      },
    };
  },
});

const { initiateUploadInternal } = await import(
  '../src/modules/videos/video/handlers/initiateUpload.js'
);
const {
  initiateVideoReplacementInternal,
  getVideoReplacementStatusInternal,
  cancelVideoReplacementInternal,
} = await import('../src/modules/videos/video-moderation/handlers/replaceVideo.js');
const { muxWebhookInternal } = await import(
  '../src/modules/videos/video/handlers/muxWebhook.js'
);
const { cleanupReplacedAssets } = await import(
  '../src/modules/videos/workers/cleanupReplacedAssets.js'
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

test('initiateUpload respects normalize_audio and generate_subtitles options and validates booleans', async () => {
  // Defaults: normalize_audio=false, generate_subtitles=true
  const defaultRes = await initiateUploadInternal({ body: { title: 'Default video' } }, userId);
  assert.equal(defaultRes.normalize_audio, false);
  assert.equal(defaultRes.generate_subtitles, true);
  let createPayload = muxCalls.at(-1)[1];
  assert.equal(createPayload.new_asset_settings.normalize_audio, false);
  assert.deepEqual(createPayload.new_asset_settings.inputs, [
    { generated_subtitles: [{ language_code: 'en', name: 'English' }] },
  ]);

  // Explicit normalize_audio=true and generate_subtitles=false
  const customRes = await initiateUploadInternal(
    { body: { title: 'Normalized no subs', normalize_audio: true, generate_subtitles: false } },
    userId,
  );
  assert.equal(customRes.normalize_audio, true);
  assert.equal(customRes.generate_subtitles, false);
  createPayload = muxCalls.at(-1)[1];
  assert.equal(createPayload.new_asset_settings.normalize_audio, true);
  assert.equal(createPayload.new_asset_settings.inputs, undefined);

  // Invalid boolean values rejected
  await assert.rejects(
    initiateUploadInternal({ body: { title: 'Bad', normalize_audio: 'yes' } }, userId),
    { status: 400 },
  );
  await assert.rejects(
    initiateUploadInternal({ body: { title: 'Bad', generate_subtitles: 0 } }, userId),
    { status: 400 },
  );
});

test('replace video initiates direct upload with existing playback policy, upload options, and supersedes abandoned waiting upload', async () => {
  const first = await initiateVideoReplacementInternal(
    {
      params: { videoId },
      body: {
        normalize_audio: true,
        generate_subtitles: false,
        reset_chapters: true,
        reset_watch_progress: false,
      },
    },
    userId,
  );
  assert.equal(first.status, 'waiting');
  assert.equal(first.playback_policy, 'signed');
  assert.equal(first.normalize_audio, true);
  assert.equal(first.generate_subtitles, false);
  assert.equal(first.reset_chapters, true);

  const firstCreate = muxCalls[0][1];
  assert.deepEqual(firstCreate.new_asset_settings.playback_policies, ['signed']);
  assert.equal(firstCreate.new_asset_settings.normalize_audio, true);
  assert.equal(firstCreate.new_asset_settings.inputs, undefined);
  assert.equal(firstCreate.new_asset_settings.passthrough, `replace:${first.replacement_id}`);

  // Initiating again while first is still waiting cancels the first upload automatically
  const second = await initiateVideoReplacementInternal(
    {
      params: { videoId },
      body: {
        normalize_audio: false,
        generate_subtitles: true,
        language_code: 'sr',
        language_name: 'Serbian',
      },
    },
    userId,
  );
  assert.equal(state.replacements.get(first.replacement_id).status, 'cancelled');
  assert.ok(muxCalls.some(([op, id]) => op === 'uploads.cancel' && id === first.upload.upload_id));

  const statusRes = await getVideoReplacementStatusInternal({ params: { videoId } });
  assert.equal(statusRes.replacement.id, second.replacement_id);
  assert.equal(statusRes.replacement.status, 'waiting');
  assert.equal(statusRes.replacement.subtitle_language_code, 'sr');
});

test('replace video rejects preparing replacement and active live stream recording', async () => {
  const rep = await initiateVideoReplacementInternal({ params: { videoId }, body: {} }, userId);
  await muxWebhookInternal(
    signed({
      type: 'video.upload.asset_created',
      data: {
        id: rep.upload.upload_id,
        asset_id: 'new-asset-1',
        new_asset_settings: { passthrough: `replace:${rep.replacement_id}` },
      },
    }),
  );
  assert.equal(state.replacements.get(rep.replacement_id).status, 'preparing');
  assert.equal(state.replacements.get(rep.replacement_id).mux_asset_id, 'new-asset-1');

  await assert.rejects(
    initiateVideoReplacementInternal({ params: { videoId }, body: {} }, userId),
    { status: 409 },
  );

  // Active live recording cannot be replaced
  state.videos.get(videoId).live_stream_id = '44444444-4444-4444-8444-444444444444';
  state.videos.get(videoId).mux_recording_completed_at = null;
  await assert.rejects(
    initiateVideoReplacementInternal({ params: { videoId }, body: {} }, userId),
    { status: 409 },
  );
});

test('full replacement ready webhook swaps asset, updates Mux thumbnail, clamps progress, deletes old asset, and ignores old asset.deleted webhook', async () => {
  const rep = await initiateVideoReplacementInternal(
    { params: { videoId }, body: { reset_chapters: true } },
    userId,
  );

  await muxWebhookInternal(
    signed({
      type: 'video.asset.ready',
      data: {
        id: 'new-asset-ready',
        upload_id: rep.upload.upload_id,
        passthrough: `replace:${rep.replacement_id}`,
        duration: 60.4,
        playback_ids: [{ id: 'new-playback-ready', policy: 'signed' }],
      },
    }),
  );

  const video = state.videos.get(videoId);
  assert.equal(video.mux_asset_id, 'new-asset-ready');
  assert.equal(video.mux_playback_id, 'new-playback-ready');
  assert.equal(video.mux_playback_id_pending_deletion, null);
  assert.equal(video.duration_seconds, 60);
  assert.equal(video.thumbnail_url, 'https://image.mux.com/new-playback-ready/thumbnail.jpg?time=0');
  assert.equal(video.mux_thumbnail_time, 0); // clamped from 100 because new duration is 60
  assert.equal(video.chapters, null); // reset_chapters was true
  assert.deepEqual(overviewCalls, [videoId]);
  assert.equal(state.watchProgress[0].progress_seconds, 60); // clamped from 95
  assert.equal(state.watchProgress[0].percentage_watched, 100);
  assert.deepEqual(reconcileCalls, [['new-asset-ready', videoId]]);

  const savedRep = state.replacements.get(rep.replacement_id);
  assert.equal(savedRep.status, 'completed');
  assert.equal(savedRep.previous_mux_asset_id, 'old-asset-1');
  assert.ok(savedRep.previous_asset_deleted_at);
  assert.ok(muxCalls.some(([op, id]) => op === 'assets.delete' && id === 'old-asset-1'));

  // Subsequent video.asset.deleted webhook for the old asset MUST NOT delete the video row!
  await muxWebhookInternal(
    signed({
      type: 'video.asset.deleted',
      data: { id: 'old-asset-1', passthrough: videoId },
    }),
  );
  assert.ok(state.videos.has(videoId));
  assert.equal(state.videos.get(videoId).mux_asset_id, 'new-asset-ready');
});

test('replacement preserves custom R2 thumbnail, resets watch_progress when requested, and aligns playback policy if changed mid-upload', async () => {
  const customThumb = `https://r2.example.test/video-thumbnails/${videoId}/custom.webp`;
  state.videos.get(videoId).thumbnail_url = customThumb;
  state.videos.get(videoId).mux_thumbnail_time = 15;

  const rep = await initiateVideoReplacementInternal(
    { params: { videoId }, body: { reset_watch_progress: true } },
    userId,
  );

  // Suppose policy was changed or Mux returned mismatched policy ('public' instead of 'signed')
  await muxWebhookInternal(
    signed({
      type: 'video.asset.ready',
      data: {
        id: 'new-asset-mismatch',
        upload_id: rep.upload.upload_id,
        passthrough: `replace:${rep.replacement_id}`,
        duration: 90,
        playback_ids: [{ id: 'wrong-policy-pb', policy: 'public' }],
      },
    }),
  );

  const video = state.videos.get(videoId);
  assert.equal(video.thumbnail_url, customThumb);
  assert.equal(video.mux_thumbnail_time, 15);
  assert.equal(video.mux_playback_id, 'created-signed-pb');
  assert.deepEqual(video.chapters, [{ title: 'Intro', startTime: 0 }]);
  assert.equal(state.watchProgress.length, 0);
  assert.ok(
    muxCalls.some(([op, id, pb]) => op === 'assets.deletePlaybackId' && id === 'new-asset-mismatch' && pb === 'wrong-policy-pb'),
  );
});

test('errored, timed-out, or cancelled replacements never affect the existing live video and orphan assets are deleted', async () => {
  const rep1 = await initiateVideoReplacementInternal({ params: { videoId }, body: {} }, userId);
  await muxWebhookInternal(
    signed({
      type: 'video.asset.errored',
      data: {
        id: 'broken-asset-1',
        passthrough: `replace:${rep1.replacement_id}`,
        errors: { messages: ['Unsupported codec'] },
      },
    }),
  );
  assert.equal(state.replacements.get(rep1.replacement_id).status, 'errored');
  assert.equal(state.replacements.get(rep1.replacement_id).error_message, 'Unsupported codec');
  assert.equal(state.videos.get(videoId).mux_status, 'ready');
  assert.equal(state.videos.get(videoId).mux_asset_id, 'old-asset-1');

  // Deleting the failed replacement asset must not delete the video
  await muxWebhookInternal(
    signed({
      type: 'video.asset.deleted',
      data: { id: 'broken-asset-1', passthrough: `replace:${rep1.replacement_id}` },
    }),
  );
  assert.ok(state.videos.has(videoId));

  // Cancel active replacement, then delayed ready arrives -> orphan asset deleted, video untouched
  const rep2 = await initiateVideoReplacementInternal({ params: { videoId }, body: {} }, userId);
  const cancelRes = await cancelVideoReplacementInternal({ params: { videoId } });
  assert.equal(cancelRes.status, 'cancelled');

  await muxWebhookInternal(
    signed({
      type: 'video.asset.ready',
      data: {
        id: 'orphan-asset-2',
        upload_id: rep2.upload.upload_id,
        passthrough: `replace:${rep2.replacement_id}`,
        duration: 50,
        playback_ids: [{ id: 'orphan-pb', policy: 'signed' }],
      },
    }),
  );
  assert.equal(state.videos.get(videoId).mux_asset_id, 'old-asset-1');
  assert.ok(muxCalls.some(([op, id]) => op === 'assets.delete' && id === 'orphan-asset-2'));
});

test('cleanupReplacedAssets retries failed previous asset deletion in the background worker', async () => {
  muxFailures['assets.delete:old-asset-1'] = 503;

  const rep = await initiateVideoReplacementInternal({ params: { videoId }, body: {} }, userId);
  await muxWebhookInternal(
    signed({
      type: 'video.asset.ready',
      data: {
        id: 'new-asset-retry',
        upload_id: rep.upload.upload_id,
        passthrough: `replace:${rep.replacement_id}`,
        duration: 80,
        playback_ids: [{ id: 'new-pb-retry', policy: 'signed' }],
      },
    }),
  );

  // Swap succeeded, but old asset is still pending deletion because Mux returned 503
  assert.equal(state.videos.get(videoId).mux_asset_id, 'new-asset-retry');
  assert.equal(state.replacements.get(rep.replacement_id).previous_mux_asset_id, 'old-asset-1');
  assert.equal(state.replacements.get(rep.replacement_id).previous_asset_deleted_at, null);

  // Worker attempt while Mux is still 503 leaves it pending
  const firstRun = await cleanupReplacedAssets({
    logger: { log() {} },
  });
  assert.equal(firstRun.scanned, 1);
  assert.equal(firstRun.deleted, 0);
  assert.equal(firstRun.failed, 1);
  assert.equal(state.replacements.get(rep.replacement_id).previous_asset_deleted_at, null);

  // Once Mux recovers, worker deletes it and marks previous_asset_deleted_at
  delete muxFailures['assets.delete:old-asset-1'];
  const secondRun = await cleanupReplacedAssets({
    logger: { log() {} },
  });
  assert.equal(secondRun.scanned, 1);
  assert.equal(secondRun.deleted, 1);
  assert.equal(secondRun.failed, 0);
  assert.ok(state.replacements.get(rep.replacement_id).previous_asset_deleted_at);
});
