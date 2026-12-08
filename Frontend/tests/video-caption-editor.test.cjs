const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { JSDOM } = require("jsdom");

test("video editor saves chapter edits, individual WebVTT cues and newly created contributors", async t => {
  const dom = new JSDOM("<div id='root'></div>", { url: "https://example.test/edit?video=v", pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement,
    CustomEvent: dom.window.CustomEvent, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true });
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const { createRoot } = require("react-dom/client");
  const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const root = createRoot(document.getElementById("root"));
  t.after(async () => { await React.act(() => root.unmount()); client.clear(); dom.window.close(); });
  const video = { id: "v", title: "Demo", chapters: [{ startTime: 5, title: "Intro" }], visibility: "private", tags: [], people: [] };
  const source = "WEBVTT\r\n\r\nNOTE metadata\r\n\r\nid-1\r\n00:01.100 --> 00:02.250 align:start\r\n<i>First</i>\r\nline two\r\n\r\n00:03.500 --> 00:04.000\r\nSecond\r\n";
  const savedCaptions = new Map([["en", "\uFEFF" + source], ["zh", source]]);
  const stream = "https://media.example/video.m3u8?token=signed";
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, stream);
    const renditions = [...savedCaptions.keys()].map(lang =>
      '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Captions, ' + lang + '",LANGUAGE="' + lang + '",URI="' + lang + '.m3u8"');
    return new Response(["#EXTM3U", '#EXT-X-MEDIA:TYPE=AUDIO,LANGUAGE="sq",NAME="Audio"', ...renditions].join("\n"));
  });
  const aiDraft = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nAI draft";
  const audioTracks = [
    { id: "en", name: "Original", language_code: "en", primary: true, can_delete: false, status: "ready" },
    { id: "sr", name: "Serbian", language_code: "sr-Latn", primary: false, can_delete: true, status: "preparing" },
  ];
  const generationRequests = [];
  let generationSucceeds = true;
  const requests = [];
  const hidden = () => null;
  const media = { currentTime: 0, play: async () => {} };
  const mocks = {
    "react-router": { Link: hidden, useNavigate: () => hidden, useSearchParams: () => [new URLSearchParams("video=v")] },
    "~/i18n": { useI18n: () => ({ t: key => key, locale: "en" }) },
    "~/functions": { getToken: () => "token" },
    "~/constants": { EUROPEAN_LANGUAGES: [{ code: "en", name: "English" }, { code: "sq", name: "Albanian" }] },
    "~/authorization/authorization": { useAuthorization: () => ({ can: permission => permission === "people.manage" }) },
    "~/env": { env: { apiBaseUrl: "https://api.example" } },
    "~/API": {
      fetchFn: async request => {
        if (request.route === "api/videos/v/playback") return { video_id: "v", mux_playback_id: "id", playback_policy: "signed", stream_url: stream, expires_at: Date.now() + 3600000 };
        if (request.route.endsWith("/audio-tracks")) return { mux_asset_id: "asset", mux_status: "ready", tracks: audioTracks };
        if (request.options.method === "PATCH" && request.route.includes("/audio-tracks/")) {
          const changes = JSON.parse(request.options.body);
          requests.push(changes);
          if (changes.name === "Serbian") throw Object.assign(new Error("Duplicate track name"), { status: 409 });
          const track = audioTracks.find(t => request.route.endsWith("/" + t.id));
          Object.assign(track, changes);
          return { track };
        }
        if (request.route === "api/people/create") {
        const body = JSON.parse(request.options.body);
        requests.push(body);
        return { person: { id: body.name, ...body, image_url: null } };
      }
      if (!request.options.body) return video; requests.push(JSON.parse(request.options.body)); return { success: true }; },
      fetchApiResponse: async (url, options) => {
        if (url.includes("/subtitle/autogenerate/")) {
          generationRequests.push([new URL(url).searchParams.get("lang"), options.method]);
          return { ok: generationSucceeds, text: async () => aiDraft };
        }
        const query = new URL(url).searchParams;
        if (query.has("list")) {
          assert.equal(query.get("list"), "generated");
          return Response.json([{ id: "generated-en", language: "en", name: "En" }]);
        }
        const lang = query.get("lang");
        if (options.method === "POST") {
          const body = JSON.parse(options.body);
          requests.push(body);
          savedCaptions.set(lang, body.vtt);
          return Response.json({ success: true });
        }
        if (options.method === "DELETE") {
          savedCaptions.delete(lang);
          return Response.json({ success: true });
        }
        if (lang === "ja") return Response.json({ code: "CAPTIONS_PROCESSING" }, { status: 202 });
        return savedCaptions.has(lang) ? new Response(savedCaptions.get(lang)) : Response.json({ code: "NO_CAPTIONS" }, { status: 404 });
      },
    },
    "../shared/roleRestrictionSection": { default: hidden, useRoleRestrictionDraft: () => React.useState({ enabled: false, roleIds: [], hideBanner: true }) },
    "../shared/videoEditorPreview": { VideoEditorPreview: ({ onMediaChange }) => {
      React.useEffect(() => { onMediaChange?.(media); return () => onMediaChange?.(null); }, [onMediaChange]);
      return React.createElement("video");
    }, useVideoPreviewRefresh: () => { const [previewRevision, refresh] = React.useReducer(n => n + 1, 0); return { previewRevision, refreshVideoPreview: refresh }; } },
    "../shared/useDraftCaptionTrack": { useDraftCaptionTrack: () => {} },
    "../shared/editorHeader": { EditorHeader: hidden },
    "../shared/thumbnailDropZone": { ThumbnailDropZone: hidden },
    "../shared/thumbnailImage": { ThumbnailImage: hidden },
    "../shared/thumbnailFramePreview": { ThumbnailFramePreview: hidden },
    "../shared/videoThumbnailSection": { VideoThumbnailSection: hidden },
    "../../../assets/DefaultProfile.webp": { default: "profile.webp" },
    "../accountPage/profileImageCropper": { default: hidden },
    "~/auth/session": { getToken: () => "token" },
    "../myVideosPage/sidebar/sidebar": { default: hidden },
    "./replaceVideoFile": { ReplaceVideoFile: hidden },
    "~/components/customSelect/customSelect": { default: props => props.id !== "captionLanguageEdit" ? null :
      React.createElement("select", { id: props.id, value: props.value, disabled: props.disabled, onChange: e => props.onChange(e.target.value) },
        props.options.map(o => React.createElement("option", { key: o.value, value: o.value, "data-completion": o.completionLabel }, o.label))) },
  };
  function load(file) {
    if (!path.extname(file)) file += fs.existsSync(file + ".ts") ? ".ts" : ".tsx";
    const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const mod = { exports: {} };
    new Function("require", "module", "exports", code)(name => {
      if (mocks[name]) return { __esModule: true, ...mocks[name] };
      if (name.endsWith(".css")) return {};
      if (name.startsWith("~/")) return load(path.resolve(__dirname, "../app", name.slice(2)));
      if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name));
      return require(name);
    }, mod, mod.exports);
    return mod.exports;
  }
  const Page = load(path.resolve(__dirname, "../app/components/editVideoPage/editVideoPage.tsx")).default;
  await React.act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page))));
  await React.act(() => new Promise(resolve => setTimeout(resolve, 25)));
  const change = (el, value) => React.act(() => {
    const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value");
    set.call(el, value);
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  const click = el => React.act(async () => el.click());
  const tab = id => document.getElementById("video-editor-tab-" + id);
  const panel = id => document.getElementById("video-editor-panel-" + id);
  assert.equal(document.querySelectorAll('[role="tab"]').length, 7);
  assert.equal(document.querySelector('[role="tab"]'), tab("preview"));
  assert.equal(tab("preview").getAttribute("aria-selected"), "true");
  assert.equal(tab("preview").textContent, "editorVideoFile");
  assert.ok(panel("preview").querySelector("video"));
  await click(tab("details"));
  assert.equal(panel("details").hidden, false);
  assert.equal(panel("chapters").hidden, true);
  assert.equal(document.querySelector("video"), null);
  await click(tab("preview"));
  assert.ok(panel("preview").querySelector("video"));
  await click(tab("chapters"));
  assert.ok(panel("chapters").querySelector("aside video"));
  assert.equal(document.querySelectorAll("video").length, 1);
  assert.equal(panel("chapters").hidden, false);
  const revealed = [];
  window.HTMLElement.prototype.scrollIntoView = function () { revealed.push(this); };
  function assertRevealed(field) {
    assert.equal(document.activeElement, field);
    const card = field.closest("[data-just-added]");
    assert.ok(card);
    assert.equal(revealed.at(-1), card);
    assert.equal(card.parentElement.lastElementChild, card);
  }
  await click(panel("chapters").querySelector(".addChapterBtn"));
  assertRevealed(panel("chapters").querySelectorAll(".chapterTitle")[1]);
  await click(panel("chapters").querySelector('[aria-label="delete · 2"]'));
  const chapter = document.querySelector(".chapterTitle");
  const chapterSave = chapter.closest(".editSection").querySelector(".saveCaptionsBtn");
  assert.ok(chapterSave.disabled);
  await change(chapter, "Renamed");
  assert.equal(chapterSave.disabled, false);
  await click(panel("chapters").querySelector(".thumbnailCancelBtn"));
  assert.equal(chapter.value, "Intro");
  assert.ok(chapterSave.disabled);
  await change(panel("chapters").querySelector('[aria-label="trimStart 1 · durationSeconds"]'), "07");
  await click(panel("chapters").querySelector('[aria-label="editorVideoPreview · Intro"]'));
  assert.equal(media.currentTime, 7);
  assert.equal(chapterSave.disabled, false);
  await click(chapterSave);
  assert.deepEqual(requests.pop(), { chapters: [{ startTime: 7, title: "Intro" }] });
  assert.ok(chapterSave.disabled);

  await click(tab("captions"));
  await React.act(() => new Promise(resolve => setTimeout(resolve, 25)));
  const languages = Array.from(document.querySelector("#captionLanguageEdit").options);
  const labels = languages.map(option => option.textContent);
  assert.deepEqual(labels, [...labels].sort((a, b) => a.localeCompare(b, "en")));
  for (const code of ["af", "ja", "mhr", "zu"]) assert.ok(languages.some(option => option.value === code));
  assert.deepEqual(languages.filter(option => option.hasAttribute("data-completion")).map(option => option.textContent), ["Chinese", "English"]);
  assert.equal(panel("chapters").hidden, true);
  assert.equal(panel("captions").hidden, false);
  assert.ok(panel("captions").querySelector("video"));
  const section = document.querySelector('textarea[aria-label="captions 1"]').closest(".editSection");
  const captionSave = section.querySelector(".saveCaptionsBtn");
  const text = section.querySelector("textarea");
  assert.equal(text.value, "<i>First</i>\nline two");
  await change(text, "Changed\nline two");
  await click(tab("visibility"));
  assert.equal(document.querySelector("video"), null);
  const publicChoice = panel("visibility").querySelector('input[name="videoVisibility"][value="public"]');
  const accessSave = panel("visibility").querySelector(".saveCaptionsBtn");
  await click(publicChoice);
  assert.equal(accessSave.disabled, false);
  await click(panel("visibility").querySelector(".thumbnailCancelBtn"));
  assert.equal(panel("visibility").querySelector('input[value="private"]').checked, true);
  assert.equal(accessSave.disabled, true);
  await React.act(() => tab("visibility").dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
  assert.equal(tab("dubbing").getAttribute("aria-selected"), "true");
  await React.act(() => new Promise(resolve => setTimeout(resolve, 20)));
  assert.equal(panel("dubbing").querySelector("li strong").textContent, "Original");
  assert.equal(panel("dubbing").querySelectorAll(".deleteCaptionsBtn:enabled").length, 1);
  assert.equal(panel("dubbing").querySelectorAll(".deleteCaptionsBtn:disabled").length, 1);
  const editOriginal = () => panel("dubbing").querySelector('li button[aria-haspopup="dialog"]');
  await click(editOriginal());
  const editDialog = document.querySelector('[role="dialog"]');
  const trackName = editDialog.querySelector('input[type="text"]');
  const language = editDialog.querySelector('button[aria-haspopup="listbox"]');
  const saveTrack = editDialog.querySelector('[type="submit"]');
  assert.deepEqual([trackName.value, language.textContent, language.disabled, saveTrack.disabled], ["Original", "English", true, true]);
  await change(trackName, "Serbian");
  await click(saveTrack);
  assert.deepEqual(requests.pop(), { name: "Serbian" });
  assert.equal(editDialog.querySelector('[role="alert"]').textContent, "Duplicate track name");
  await change(trackName, "Narration");
  await click(saveTrack);
  assert.deepEqual(requests.pop(), { name: "Narration" });
  await React.act(() => new Promise(resolve => setTimeout(resolve, 230)));
  assert.equal(panel("dubbing").querySelector("li strong").textContent, "Narration");
  await click(panel("dubbing").querySelector('li:nth-child(2) button[aria-haspopup="dialog"]'));
  const alternate = document.querySelector('[role="dialog"]');
  const picker = alternate.querySelector('button[aria-haspopup="listbox"]');
  assert.equal(picker.disabled, false);
  assert.equal(picker.textContent, new Intl.DisplayNames(["en"], { type: "language" }).of("sr-Latn"));
  await click(picker);
  await click([...alternate.querySelectorAll('[role="option"]')].find(option => option.textContent === "Albanian"));
  assert.equal(picker.textContent, "Albanian");
  await click(alternate.querySelector('[type="submit"]'));
  assert.deepEqual(requests.pop(), { language_code: "sq" });
  await React.act(() => new Promise(resolve => setTimeout(resolve, 230)));
  assert.equal(document.querySelector('[role="dialog"]'), null);
  await React.act(() => tab("dubbing").dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })));
  assert.equal(tab("captions").getAttribute("aria-selected"), "true");
  assert.equal(text.value, "Changed\nline two");
  const end = section.querySelector('[aria-label="trimEnd 1"]');
  const part = (group, unit) => group.querySelector('[aria-label$=" · duration' + unit + '"]');
  const seconds = part(end, "Seconds"), ms = part(end, "Milliseconds");
  const key = (el, value) => React.act(() => el.dispatchEvent(new window.KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true })));
  const paste = (el, value) => React.act(() => {
    const evt = new window.Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(evt, "clipboardData", { value: { getData: () => value } });
    el.dispatchEvent(evt);
  });
  await React.act(() => seconds.focus());
  await click(seconds);
  assert.deepEqual([seconds.selectionStart, seconds.selectionEnd], [0, 2]);
  await key(seconds, "ArrowRight");
  assert.equal(document.activeElement, ms);
  assert.equal(ms.selectionEnd, 3);
  await key(ms, "ArrowUp");
  assert.equal(ms.value, "251");
  await key(ms, "ArrowLeft");
  await change(seconds, "");
  assert.ok(captionSave.disabled);
  const nextStart = section.querySelector('[aria-label="trimStart 2"]');
  await change(seconds, "03");
  assert.equal(document.activeElement, ms);
  await change(ms, "501");
  assert.ok(captionSave.disabled);
  assert.equal(end.getAttribute("aria-invalid"), "true");
  assert.equal(nextStart.getAttribute("aria-invalid"), "true");
  await change(ms, "500");
  assert.equal(captionSave.disabled, false);
  assert.equal(nextStart.getAttribute("aria-invalid"), "false");
  await paste(seconds, "00:03");
  await click(captionSave);
  assert.ok(requests.pop().vtt.includes("00:03.000 align:start"));
  await paste(seconds, "00:02.500");
  assert.equal(captionSave.disabled, false);
  await click(captionSave);
  assert.deepEqual(requests.pop(), { vtt: source.replace("<i>First</i>", "Changed").replace("00:02.250", "00:02.500") });
  assert.ok(captionSave.disabled);
  await click(section.querySelector(".addChapterBtn"));
  assert.equal(section.querySelectorAll("textarea").length, 3);
  assertRevealed(section.querySelectorAll("textarea")[2]);
  assert.deepEqual([...section.querySelectorAll('[aria-label="trimStart 3"] input')].map(el => el.value), ["00", "00", "04", "000"]);
  assert.ok(captionSave.disabled);
  await change(section.querySelector('textarea[aria-label="captions 3"]'), "New caption");
  assert.equal(captionSave.disabled, false);
  await click(section.querySelector('button[aria-label="delete · captions 3"]'));
  assert.equal(section.querySelectorAll("textarea").length, 2);
  assert.ok(captionSave.disabled);
  await click([...section.querySelectorAll("button")].find(button => button.textContent === "WebVTT"));
  const raw = section.querySelector('textarea[aria-label="WebVTT"]');
  assert.equal(raw.value.replace(/\r\n/g, "\n"), source.replace(/\r\n/g, "\n").replace("<i>First</i>", "Changed").replace("00:02.250", "00:02.500"));
  await change(raw, source.replace("00:02.250", "00:03.501"));
  assert.ok(captionSave.disabled);
  assert.equal(raw.getAttribute("aria-invalid"), "true");
  await change(raw, "WEBVTT\n\n00:01.000 --> 00:02.000\nPasted");
  await click(section.querySelector('button[aria-pressed="false"]'));
  assert.equal(section.querySelector('textarea[aria-label="captions 1"]').value, "Pasted");

  const generate = () => section.querySelector(".generateAIBtn");
  const captionText = () => section.querySelector('textarea[aria-label="captions 1"]');
  const pickLanguage = async lang => {
    await React.act(async () => {
      const select = section.querySelector("select");
      select.value = lang;
      select.dispatchEvent(new window.Event("change", { bubbles: true }));
    });
    await React.act(() => new Promise(resolve => setTimeout(resolve, 15)));
  };
  assert.equal(generate().textContent, "editorRegenerateAI");
  window.confirm = () => false;
  await click(generate());
  assert.equal(generationRequests.length, 0);
  window.confirm = () => true;
  generationSucceeds = false;
  await click(generate());
  assert.equal(captionText().value, "Pasted");
  assert.equal(generate().textContent, "editorRegenerateAI");
  const writesBeforeGeneration = requests.length;
  generationSucceeds = true;
  await click(generate());
  assert.equal(captionText().value, "AI draft");
  assert.equal(section.querySelector(".saveCaptionsBtn").disabled, false);
  assert.deepEqual(generationRequests, [["en", "GET"], ["en", "GET"]]);
  assert.equal(requests.length, writesBeforeGeneration);
  await pickLanguage("sq");
  assert.equal(generate().textContent, "editorGenerateAI");
  assert.equal(section.querySelector("textarea, dl, .captionsActions, .addChapterBtn"), null);
  const chooseFile = files => React.act(async () => {
    const input = section.querySelector('input[type="file"][accept*=".vtt"]');
    Object.defineProperty(input, "files", { value: files, configurable: true });
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
  });
  const file = value => new File([value], "captions.vtt", { type: "text/vtt" });
  await chooseFile([]);
  assert.equal(captionText(), null);
  await chooseFile([file("WEBVTT\n\nNOTE empty track")]);
  assert.equal(section.querySelector('[role="alert"]').textContent, "editorInvalidWebVttFile");
  assert.equal(captionText(), null);
  const imported = "WEBVTT\n\n00:00:02.000 --> 00:00:05.000\nFrom file";
  const beforeImport = requests.length;
  await chooseFile([file(imported)]);
  assert.equal(captionText().value, "From file");
  assert.equal(requests.length, beforeImport);
  await click(section.querySelector(".saveCaptionsBtn"));
  assert.deepEqual(requests.pop(), { vtt: imported });
  await pickLanguage("ja");
  assert.equal(section.querySelector("select").disabled, false);
  await pickLanguage("sq");
  assert.equal(captionText().value, "From file");
  await click(section.querySelector(".deleteCaptionsBtn"));
  await React.act(() => new Promise(resolve => setTimeout(resolve, 20)));
  assert.equal(section.querySelector('option[value="sq"]').hasAttribute("data-completion"), false);
  await click(section.querySelector(".manualCaptionBtn"));
  assert.equal(captionText().value, "");
  assert.equal(section.querySelector(".deleteCaptionsBtn"), null);
  assert.ok(section.querySelector(".saveCaptionsBtn").disabled);
  await change(captionText(), "Manual caption");
  assert.equal(section.querySelector(".saveCaptionsBtn").disabled, false);
  await pickLanguage("en");
  await pickLanguage("sq");
  assert.equal(captionText(), null);
  await click(generate());
  assert.equal(captionText().value, "AI draft");
  assert.equal(section.querySelector(".deleteCaptionsBtn"), null);

  await click(tab("contributors"));
  const contributors = panel("contributors");
  const contributorSave = contributors.querySelector(".captionsButtonGroup .saveCaptionsBtn");
  for (const [role, firstName] of [["speakersTitle", "Ada"], ["chairsTitle", "Grace"]]) {
    const triggers = contributors.querySelectorAll(".contributorFieldHeading button");
    assert.equal(triggers.length, 1);
    const button = triggers[0];
    await click(button);
    const form = document.querySelector('[role="dialog"] form');
    assert.equal(form.querySelector('input[value="speaker"]').checked, true);
    if (role === "chairsTitle") await click(form.querySelector('input[value="chair"]'));
    await change(form.querySelector('[placeholder="firstName"]'), firstName);
    await change(form.querySelector('[placeholder="lastName"]'), "Example");
    await click(form.querySelector('[type="submit"]'));
    assert.deepEqual(requests.pop(), { name: firstName + " Example", description: "" });
    assert.match(contributors.querySelectorAll(".contributorSearchContainer")[role === "chairsTitle" ? 1 : 0].querySelector(".contributorChip").textContent, new RegExp(firstName));
    await React.act(() => new Promise(resolve => setTimeout(resolve, 220)));
  }
  assert.equal(contributorSave.disabled, false);
  await click(contributorSave);
  assert.deepEqual(requests.pop(), { speakers: ["Ada Example"], chairs: ["Grace Example"] });

});
