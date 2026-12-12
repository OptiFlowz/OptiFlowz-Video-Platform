const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, window, VTTCue) {
  const source = fs.readFileSync(path.join(__dirname, "../app/components", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function("require", "exports", "window", "VTTCue", outputText)(require, exports, window, VTTCue);
  return exports;
}

test("caption validation agrees with row errors across notes, overlaps and empty tracks", () => {
  const { readCaptions, writeCaptions, captionTimings, canSaveCaptions } = load("shared/captionDocument.ts");
  const first = "WEBVTT\n\nid\n00:00.000 --> 00:02.000 align:start\nOne\n\nNOTE example";
  const valid = first + "\n\n00:02.000 --> 00:04.000\nTwo\nlines\n";
  const overlap = valid.replace("00:02.000 -->", "00:01.999 -->");
  const rows = captionTimings(readCaptions(overlap));
  assert.equal(rows[0].overlapsNext, true);
  assert.equal(rows[0].invalidEnd, true);
  assert.equal(rows[1].invalidStart, true);
  for (const text of [valid, valid.replaceAll("\n", "\r\n")]) {
    assert.equal(writeCaptions(readCaptions(text)), text);
    assert.equal(canSaveCaptions(text), true);
  }
  for (const text of ["WEBVTT", overlap, valid.replace("One", " "), valid.replace("00:04.000", "bad")]) {
    assert.equal(canSaveCaptions(text), false);
  }
});

test("player reuses cue text, refreshes edited cues and detaches removed tracks", () => {
  const window = new EventTarget();
  window.setInterval = () => assert.fail("loaded captions should not start polling");
  window.clearInterval = () => {};
  let reads = 0;
  class Cue {
    text = "One";
    startTime = 0;
    endTime = 2;
    getCueAsHTML() { reads++; return { textContent: this.text }; }
  }
  const { watchPlayerTranscript, TRANSCRIPT_EVENT, TRANSCRIPT_REQUEST_EVENT } =
    load("playPage/playerCollection/transcript.ts", window, Cue);
  const cue = new Cue();
  const track = Object.assign(new EventTarget(), { kind: "captions", mode: "showing", language: "en", cues: [cue] });
  const textTracks = Object.assign(new EventTarget(), { 0: track, length: 1 });
  const events = [];
  window.addEventListener(TRANSCRIPT_EVENT, e => events.push(e.detail));
  const stop = watchPlayerTranscript({ media: { nativeEl: { textTracks } } }, "video");
  track.dispatchEvent(new Event("cuechange"));
  assert.equal(events.length, 1);
  window.dispatchEvent(new Event(TRANSCRIPT_REQUEST_EVENT));
  assert.equal(reads, 1);
  cue.text = "Two";
  window.dispatchEvent(new Event(TRANSCRIPT_REQUEST_EVENT));
  assert.equal(events.at(-1).cues[0].text, "Two");
  textTracks.length = 0;
  textTracks.dispatchEvent(new Event("removetrack"));
  assert.equal(events.at(-1).hasTrack, false);
  stop();
  window.dispatchEvent(new Event(TRANSCRIPT_REQUEST_EVENT));
  assert.equal(events.length, 4);
});
