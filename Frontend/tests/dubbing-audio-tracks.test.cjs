const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, imports) {
  const mod = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } });
  new Function("module", "exports", "require", outputText)(mod, mod.exports, name => {
    assert.ok(imports[name], "Unexpected import " + name);
    return imports[name];
  });
  return mod.exports;
}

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
  const { exportAudioTrack } = load("app/components/editVideoPage/downloadAudioTrack.ts", { mediabunny: await import("mediabunny") });
  const url = "http://127.0.0.1:" + server.address().port + "/track.m3u8";
  await assert.rejects(exportAudioTrack(url, AbortSignal.abort(), () => {}), { name: "AbortError" });
  const blob = await exportAudioTrack(url, new AbortController().signal, () => {});
  assert.equal(blob.type, "audio/mp4");
  fs.writeFileSync(path.join(tmp, "saved.m4a"), Buffer.from(await blob.arrayBuffer()));
  const { streams } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries",
    "stream=codec_type,duration", "-of", "json", "saved.m4a"], { cwd: tmp }));
  assert.deepEqual(streams.map(s => s.codec_type), ["audio"]);
  assert.ok(Number(streams[0].duration) >= 1 && Number(streams[0].duration) < 1.1);
});
