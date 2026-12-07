const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, imports) {
  const mod = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, { fileName: file, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } });
  new Function("module", "exports", "require", outputText)(mod, mod.exports, name => {
    assert.ok(imports[name], "Unexpected import " + name);
    return imports[name];
  });
  return mod.exports;
}

function panelFixture(onRemove = () => {}) {
  const React = require("react");
  const messages = require("../app/locales/en.json");
  const tracks = [
    { id: "original", primary: true, can_delete: false, name: "Default" },
    { id: "alternate", primary: false, can_delete: true, name: "French" },
  ];
  const common = {
    react: React, "react/jsx-runtime": require("react/jsx-runtime"),
    "~/i18n": { useI18n: () => ({ locale: "en", t: key => messages[key] }) },
  };
  const { DubbingPanel } = load("app/components/editVideoPage/dubbingPanel.tsx", {
    ...common,
    "../confirmPopup/useConfirm": load("app/components/confirmPopup/useConfirm.tsx", common),
    "../confirmPopup/confirmDialog": load("app/components/confirmPopup/confirmDialog.tsx", { ...common, "react-dom": require("react-dom") }),
    "@tanstack/react-query": { useQuery: () => ({ data: { tracks }, refetch: async () => {} }) },
    "~/constants": { EditSVG: React.createElement("svg"), DeleteSVG: React.createElement("svg") },
    "../shared/videoSectionHeading": { VideoSectionHeading: () => null },
    "../quizEngine/EditorPopup": { __esModule: true, default: () => null }, "./addAudioTrackForm": {}, "./editAudioTrackForm": {},
    "./audioTracks": { audioTracksApi: () => ({ remove: onRemove }) }, "./dubbingPanel.module.css": { default: {} },
  });
  return React.createElement(DubbingPanel, { videoId: "v", token: "t", active: true, onChanged: async () => {} });
}

test("the original track shows a disabled delete action and explains why", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const { JSDOM } = require("jsdom");
  const messages = require("../app/locales/en.json");
  const html = renderToStaticMarkup(panelFixture());
  const doc = new JSDOM(html).window.document;
  const [original, alternate] = doc.querySelectorAll('li button[aria-label^="Delete"]');
  const pencils = [...doc.querySelectorAll('li button[aria-label^="Edit"]')];
  assert.deepEqual(pencils.map(button => button.title), ["Edit · Default", "Edit · French"]);
  assert.ok(pencils.every(button => !button.disabled && !button.textContent && button.querySelector("svg")));
  assert.ok(original.disabled);
  assert.equal(doc.getElementById(original.getAttribute("aria-describedby")).textContent, messages.editorOriginalAudioDeleteHint);
  assert.equal(alternate.disabled, false);
  assert.equal(alternate.textContent, "");
  assert.equal(alternate.title, alternate.getAttribute("aria-label"));
  assert.ok(original.querySelector("svg") && alternate.querySelector("svg"));
});

test("audio deletion needs explicit approval in the shared dialog", async t => {
  const { JSDOM } = require("jsdom");
  const { act } = require("react");
  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  Object.assign(global, {
    window: dom.window, document: dom.window.document,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true,
  });
  const { createRoot } = require("react-dom/client");
  const root = createRoot(document.getElementById("root"));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    for (const key of ["window", "document", "requestAnimationFrame", "cancelAnimationFrame", "IS_REACT_ACT_ENVIRONMENT"]) delete global[key];
  });
  const removed = [];
  await act(() => root.render(panelFixture(track => removed.push(track.id))));
  for (const approve of [false, true]) {
    await act(() => document.querySelector('li:nth-child(2) button[aria-label^="Delete"]').click());
    const dialog = document.querySelector('[role="dialog"]');
    assert.match(dialog.querySelector("h3").textContent, /French/);
    assert.deepEqual(removed, []);
    const button = [...dialog.querySelectorAll("button")].find(el => el.textContent === (approve ? "Delete" : "Cancel"));
    await act(() => button.click());
    const panel = dialog.querySelector("h3").parentElement;
    const end = new window.Event("transitionend");
    Object.defineProperty(end, "propertyName", { value: "opacity" });
    await act(async () => panel.dispatchEvent(end));
    assert.equal(document.querySelector('[role="dialog"]'), null);
    assert.deepEqual(removed, approve ? ["alternate"] : []);
  }
});

test("audio management follows signed upload and authorization contracts", async t => {
  const requests = [], puts = [];
  const fetchFn = async req => {
    requests.push(req);
    if (req.route.endsWith("/upload-url")) return { upload_url: "https://storage.test/put", upload_key: "temp/key", content_type: "audio/mpeg" };
    if (req.options.method === "POST") return { track: { id: "new", status: "preparing" } };
    if (req.options.method === "DELETE") return { success: true };
    return { tracks: [] };
  };
  let putStatus = 200;
  const original = global.XMLHttpRequest;
  global.XMLHttpRequest = class {
    upload = {};
    headers = {};
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(key, value) { this.headers[key] = value; }
    send(body) {
      puts.push({ url: this.url, method: this.method, headers: this.headers, body });
      this.upload.onprogress({ lengthComputable: true, loaded: 3, total: 3 });
      this.status = putStatus; this.onload();
    }
  };
  t.after(() => { if (original) global.XMLHttpRequest = original; else delete global.XMLHttpRequest; });
  const transfer = load("app/components/uploadPage/uploadFileToMux.ts", {});
  const { audioTracksApi, validAudioFile } = load("app/components/editVideoPage/audioTracks.ts", {
    "~/API": { fetchFn }, "../uploadPage/uploadFileToMux": transfer,
  });
  const api = audioTracksApi("video-1", "example-token");
  const signal = new AbortController().signal;
  const base = "api/video-moderation/video-1/audio-tracks";
  const file = new File(["abc"], "dub.MP3");
  assert.deepEqual(await api.list(signal), { tracks: [] });
  const progress = [];
  const result = await api.add(file, "sr", " Serbian ", signal, value => progress.push(value));
  assert.equal(result.track.status, "preparing");
  assert.deepEqual(requests.map(r => r.route), [base, base + "/upload-url", base]);
  assert.deepEqual(JSON.parse(requests[1].options.body), { size: 3, content_type: "audio/mpeg" });
  assert.deepEqual(JSON.parse(requests[2].options.body), { upload_key: "temp/key", language_code: "sr", name: "Serbian" });
  assert.deepEqual(puts, [{ url: "https://storage.test/put", method: "PUT", headers: { "Content-Type": "audio/mpeg" }, body: file }]);
  assert.deepEqual(progress, [100]);
  putStatus = 403;
  await assert.rejects(api.add(file, "sr", "", signal, () => {}));
  assert.equal(requests.at(-1).route, base + "/upload-url");
  assert.equal(requests.length, 4);
  for (const invalid of [
    new File(["abc"], "video.mp4", { type: "video/mp4" }),
    new File([], "empty.wav"), { name: "huge.flac", type: "audio/flac", size: 500 * 1024 * 1024 + 1 },
  ]) {
    assert.equal(validAudioFile(invalid), false);
    await assert.rejects(api.add(invalid, "en", "", signal, () => {}));
  }
  assert.throws(() => api.remove({ primary: true, can_delete: true, id: "original" }, signal));
  assert.throws(() => api.remove({ primary: false, can_delete: false, id: "locked" }, signal));
  assert.equal(requests.length, 4);
  await api.remove({ primary: false, can_delete: true, id: "alternate" }, signal);
  assert.equal(requests.at(-1).route, base + "/alternate");
  assert.equal(requests.at(-1).options.method, "DELETE");
  for (const changes of [{ name: "Narration" }, { language_code: "en-US" }, { name: "Serbian", language_code: "sr-Latn" }]) {
    await api.update("original", changes, signal);
    const request = requests.at(-1);
    assert.equal(request.route, base + "/original");
    assert.equal(request.options.method, "PATCH");
    assert.equal(request.options.headers["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(request.options.body), changes);
    assert.equal(request.options.signal, signal);
  }
  assert.ok(requests.every(r => r.options.headers.Authorization === "Bearer example-token"));
});

test("downloading a muxed HLS track produces a standalone audio-only M4A", async t => {
  const { spawnSync, execFileSync } = require("node:child_process");
  if (spawnSync("ffmpeg", ["-version"]).status !== 0 || spawnSync("ffprobe", ["-version"]).status !== 0) {
    return t.skip("requires ffmpeg and ffprobe");
  }
  const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "optiflowz-audio-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=s=16x16:d=1",
    "-f", "lavfi", "-i", "sine=duration=1", "-c:v", "libx264", "-c:a", "aac", "-f", "hls", "track.m3u8"], { cwd: tmp });
  const server = require("node:http").createServer((req, res) => {
    const file = path.join(tmp, path.basename(new URL(req.url, "http://localhost").pathname));
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const { exportAudioTrack } = load("app/components/editVideoPage/downloadAudioTrack.ts", { mediabunny: await import("mediabunny"), "../shared/hlsAttributes": load("app/components/shared/hlsAttributes.ts", {}) });
  const url = "http://127.0.0.1:" + server.address().port + "/track.m3u8";
  await assert.rejects(exportAudioTrack(url, AbortSignal.abort(), () => {}), { name: "AbortError" });
  const progress = [];
  const blob = await exportAudioTrack(url, new AbortController().signal, percent => progress.push(percent));
  assert.ok(progress.every(percent => Number.isInteger(percent) && percent >= 0 && percent <= 100));
  assert.equal(progress.at(-1), 100);
  assert.equal(blob.type, "audio/mp4");
  fs.writeFileSync(path.join(tmp, "saved.m4a"), Buffer.from(await blob.arrayBuffer()));
  const { streams } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries",
    "stream=codec_type,duration", "-of", "json", "saved.m4a"], { cwd: tmp }));
  assert.deepEqual(streams.map(s => s.codec_type), ["audio"]);
  assert.ok(Number(streams[0].duration) >= 1 && Number(streams[0].duration) < 1.1);
});

test("audio export picks audio-only or lowest-bandwidth variant and fetches segments in parallel", async t => {
  const { spawnSync, execFileSync } = require("node:child_process");
  if (spawnSync("ffmpeg", ["-version"]).status !== 0 || spawnSync("ffprobe", ["-version"]).status !== 0) {
    return t.skip("requires ffmpeg and ffprobe");
  }
  const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "optiflowz-audio-fast-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  // Generate 6s multi-segment muxed low-bitrate TS (6 x 1s segments)
  execFileSync("ffmpeg", [
    "-loglevel", "error",
    "-f", "lavfi", "-i", "color=s=32x32:r=10:d=6",
    "-f", "lavfi", "-i", "sine=duration=6",
    "-c:v", "libx264", "-g", "10", "-c:a", "aac",
    "-hls_time", "1", "-hls_playlist_type", "vod",
    "-hls_segment_filename", "low_%03d.ts",
    "-f", "hls", "low.m3u8",
  ], { cwd: tmp });

  // Generate 3s fMP4 audio-only HLS (#EXT-X-MAP + .m4s segments)
  execFileSync("ffmpeg", [
    "-loglevel", "error",
    "-f", "lavfi", "-i", "sine=duration=3",
    "-c:a", "aac",
    "-hls_time", "1", "-hls_playlist_type", "vod",
    "-hls_segment_type", "fmp4", "-hls_fmp4_init_filename", "audio_init.mp4",
    "-hls_segment_filename", "audio_%03d.m4s",
    "-f", "hls", "audio_only.m3u8",
  ], { cwd: tmp });

  // Master playlist with muxed variants only (high 1080p vs low 270p)
  fs.writeFileSync(path.join(tmp, "master_muxed.m3u8"), [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    '#EXT-X-STREAM-INF:BANDWIDTH=6000000,AVERAGE-BANDWIDTH=5500000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"',
    "high_forbidden.m3u8",
    '#EXT-X-STREAM-INF:BANDWIDTH=450000,AVERAGE-BANDWIDTH=400000,RESOLUTION=480x270,CODECS="avc1.42c01e,mp4a.40.2"',
    "low.m3u8",
  ].join("\n"));

  // Master playlist with dedicated audio-only EXT-X-MEDIA rendition
  fs.writeFileSync(path.join(tmp, "master_demuxed.m3u8"), [
    "#EXTM3U",
    "#EXT-X-VERSION:6",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="audio_only.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",AUDIO="aud"',
    "video_forbidden.m3u8",
  ].join("\n"));

  const requested = [];
  let inFlightSegments = 0;
  let maxInFlightSegments = 0;
  const server = require("node:http").createServer((req, res) => {
    const name = path.basename(new URL(req.url, "http://localhost").pathname);
    requested.push(name);
    const file = path.join(tmp, name);
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    const isSegment = name.endsWith(".ts") || name.endsWith(".m4s");
    if (isSegment) {
      inFlightSegments++;
      maxInFlightSegments = Math.max(maxInFlightSegments, inFlightSegments);
    }
    const data = fs.readFileSync(file);
    setTimeout(() => {
      if (isSegment) inFlightSegments--;
      if (!res.writableEnded) res.end(data);
    }, isSegment ? 40 : 0);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });

  const base = "http://127.0.0.1:" + server.address().port + "/";
  const { exportAudioTrack } = load("app/components/editVideoPage/downloadAudioTrack.ts", { mediabunny: await import("mediabunny"), "../shared/hlsAttributes": load("app/components/shared/hlsAttributes.ts", {}) });

  // 1. Muxed master playlist: must pick low.m3u8 (never high_forbidden.m3u8) and fetch segments concurrently
  const muxedProgress = [];
  const muxedBlob = await exportAudioTrack(base + "master_muxed.m3u8", new AbortController().signal, p => muxedProgress.push(p));
  assert.ok(!requested.includes("high_forbidden.m3u8"), "should not fetch high-bitrate variant");
  assert.ok(requested.includes("low.m3u8"), "should fetch lowest-bandwidth variant");
  assert.ok(maxInFlightSegments >= 4, `expected parallel segment fetches, saw max ${maxInFlightSegments}`);
  assert.equal(muxedProgress.at(-1), 100);
  for (let i = 1; i < muxedProgress.length; i++) {
    assert.ok(muxedProgress[i] > muxedProgress[i - 1], "progress should be strictly increasing");
  }
  fs.writeFileSync(path.join(tmp, "muxed_out.m4a"), Buffer.from(await muxedBlob.arrayBuffer()));
  const muxedProbe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries",
    "stream=codec_type,duration", "-of", "json", "muxed_out.m4a"], { cwd: tmp }));
  assert.deepEqual(muxedProbe.streams.map(s => s.codec_type), ["audio"]);
  assert.ok(Number(muxedProbe.streams[0].duration) >= 5.8 && Number(muxedProbe.streams[0].duration) < 6.3);

  // 2. Demuxed master playlist with fMP4 audio-only rendition: must never fetch video_forbidden.m3u8
  requested.length = 0;
  const demuxedBlob = await exportAudioTrack(base + "master_demuxed.m3u8", new AbortController().signal, () => {});
  assert.ok(!requested.includes("video_forbidden.m3u8"), "should not fetch video variant when audio rendition exists");
  assert.ok(requested.includes("audio_only.m3u8"));
  assert.ok(requested.includes("audio_init.mp4"));
  fs.writeFileSync(path.join(tmp, "demuxed_out.m4a"), Buffer.from(await demuxedBlob.arrayBuffer()));
  const demuxedProbe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries",
    "stream=codec_type,duration", "-of", "json", "demuxed_out.m4a"], { cwd: tmp }));
  assert.deepEqual(demuxedProbe.streams.map(s => s.codec_type), ["audio"]);
  assert.ok(Number(demuxedProbe.streams[0].duration) >= 2.8 && Number(demuxedProbe.streams[0].duration) < 3.3);

  // 3. Mid-flight abort cleanly cancels in-flight downloads
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 15);
  t.after(() => clearTimeout(abortTimer));
  await assert.rejects(exportAudioTrack(base + "master_muxed.m3u8", controller.signal, () => {}), { name: "AbortError" });
});
