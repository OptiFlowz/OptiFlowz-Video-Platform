const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { JSDOM } = require("jsdom");

test("upload supports manual captions, WebVTT import, cue preview and chapter drafts", async t => {
  const dom = new JSDOM("<div id='root'></div>", { url: "https://example.test/upload", pretendToBeVisual: true });
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement,
    CustomEvent: dom.window.CustomEvent, requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true });
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  const { createRoot } = require("react-dom/client");
  const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const root = createRoot(document.getElementById("root"));
  t.after(async () => { await React.act(() => root.unmount()); client.clear(); dom.window.close(); });
  globalThis.XMLHttpRequest = dom.window.XMLHttpRequest;
  window.confirm = () => true;
  const hidden = () => null;
  const saved = [];
  const captionSaveUrls = [];
  const vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nUploaded cue";
  const media = { currentTime: 0, play: async () => {} };
  const mocks = {
    "react-router": { Link: hidden, useNavigate: () => hidden },
    "~/i18n": { useI18n: () => ({ t: key => key, locale: "en" }) },
    "~/functions": { getToken: () => "token" },
    "~/constants": { EUROPEAN_LANGUAGES: [{ code: "en", name: "English" }, { code: "sr", name: "Serbian" }] },
    "~/env": { env: { apiBaseUrl: "" } },
    "~/authorization/authorization": { useAuthorization: () => ({ can: permission => permission === "people.manage" }) },
    "../shared/roleRestrictionSection": { default: hidden, useRoleRestrictionDraft: () => React.useState({ enabled: false, roleIds: [] }) },
    "../shared/useConstrainedSticky": { useConstrainedSticky: () => ({}) },
    "../shared/thumbnailDropZone": { ThumbnailDropZone: hidden }, "../shared/thumbnailImage": { ThumbnailImage: hidden },
    "../shared/thumbnailFramePreview": { ThumbnailFramePreview: hidden },
    "../shared/useDraftCaptionTrack": { useDraftCaptionTrack: () => {} },
    "../shared/videoEditorPreview": {
      useVideoPreviewRefresh: () => ({ refreshVideoPreview: async () => {} }),
      VideoEditorPreview: ({onMediaChange}) => {
        React.useEffect(() => { onMediaChange?.(media); return () => onMediaChange?.(null); }, [onMediaChange]);
        return null;
      },
    },
    "../myVideosPage/sidebar/sidebar": { default: hidden },
    "../../../assets/DefaultProfile.webp": { default: "profile.webp" },
    "../accountPage/profileImageCropper": { default: hidden },
    "~/auth/session": { getToken: () => "token" },
    "./videoFilePicker": { VideoFilePicker: ({onChange}) => React.createElement("button", { id: "pick", onClick: () => onChange(new File(["demo"], "demo.mp4")) }) },
    "./uploadFileToMux": { uploadFileToMux: async () => {} },
    "./videoUploadOptions": { VideoUploadOptions: hidden, videoUploadOptions: () => ({}) },
    "~/components/customSelect/customSelect": { default: ({value, options, onChange, id}) => React.createElement("select", { value, id, onChange: e => onChange(e.target.value) },
      options.map(o => React.createElement("option", { key: o.value, value: o.value }, o.label))) },
    "~/API": {
      fetchApiResponse: async (url, options) => {
        if (options.method === "POST") { captionSaveUrls.push(new URL(url, document.baseURI)); saved.push(JSON.parse(options.body)); return new Response(null, {status: 200}); }
        return url.includes("list=") ? Response.json([]) : new Response(null, {status: 404});
      },
      fetchFn: async ({route, options}) => {
        if (route === "api/people/create") {
          const person = JSON.parse(options.body); return { person: { id: person.name, ...person, image_url: null } };
        }
        if (route.endsWith("/initiate")) return {video_id: "v", upload: { upload_url: "/mock" }};
        if (route.endsWith("/generate-chapters")) return {chapters: [{startTime: 1, title: "Generated chapter"}]};
        if (options.body) { saved.push(JSON.parse(options.body)); return { success: true }; }
        return { id: "v", duration_seconds: 4 };
      },
    },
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
  const Page = load(path.resolve(__dirname, "../app/components/uploadPage/uploadPage.tsx")).default;
  await React.act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page))));
  await React.act(() => new Promise(resolve => setTimeout(resolve, 25)));
  const change = (el, value) => React.act(() => {
    const { set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value");
    set.call(el, value);
    el.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  const click = el => React.act(async () => el.click());
  await click(document.getElementById("pick"));
  await change(document.getElementById("uploadVideoTitle"), "Demo");
  await click(document.querySelector(".uploadBtn"));
  await click(document.querySelector(".uploadBtn"));
  const captions = document.querySelector(".captionToolbar").closest(".editSection");
  const chapters = document.querySelector(".chaptersContainer").closest(".editSection");
  assert.equal(captions.querySelector("textarea"), null);
  assert.equal(captions.querySelector(".captionsActions"), null);
  assert.ok(chapters.querySelector(".generateAIBtn").disabled);
  await click(captions.querySelector(".manualCaptionBtn"));
  assert.ok(captions.querySelector('textarea[aria-label="captions 1"]'));
  const lang = document.querySelector("#captionLanguageStep2");
  await React.act(async () => { lang.value = "ja"; lang.dispatchEvent(new window.Event("change", { bubbles: true })); });
  const file = captions.querySelector('input[type="file"]');
  Object.defineProperty(file, "files", {value: [new File([vtt], "track.vtt", {type: "text/vtt"})]});
  await React.act(async () => file.dispatchEvent(new window.Event("change", { bubbles: true })));
  assert.equal(captions.querySelector("textarea").value, "Uploaded cue");
  await click(captions.querySelector('[aria-label^="editorVideoPreview"]'));
  assert.equal(media.currentTime, 1);
  assert.equal(captions.querySelector(".deleteCaptionsBtn"), null);
  await click(captions.querySelector(".saveCaptionsBtn"));
  assert.deepEqual(saved.at(-1), { vtt });
  assert.equal(captionSaveUrls.at(-1).searchParams.get("lang"), "ja");
  assert.equal(captionSaveUrls.at(-1).searchParams.get("name"), "Japanese");
  assert.equal(captions.querySelector(".generateAIBtn").textContent, "editorRegenerateAI");
  await click(chapters.querySelector(".generateAIBtn"));
  assert.equal(chapters.querySelector(".chapterTitle").value, "Generated chapter");
  media.currentTime = 0;
  await click(chapters.querySelector('[aria-label="editorVideoPreview · Generated chapter"]'));
  assert.equal(media.currentTime, 1);
  await click(chapters.querySelector(".saveCaptionsBtn"));
  assert.deepEqual(saved.at(-1), {chapters: [{title: "Generated chapter", startTime: 1}]});

  for (const [role, name] of [["speakersTitle", "Ada"], ["chairsTitle", "Grace"]]) {
    const triggers = document.querySelectorAll(".contributorFieldHeading button");
    assert.equal(triggers.length, 1);
    const add = triggers[0];
    await click(add);
    const form = document.querySelector('[role="dialog"] form');
    assert.equal(form.querySelector('input[value="speaker"]').checked, true);
    if (role === "chairsTitle") await click(form.querySelector('input[value="chair"]'));
    await change(form.querySelector('[placeholder="firstName"]'), name);
    await change(form.querySelector('[placeholder="lastName"]'), "Example");
    await click(form.querySelector('[type="submit"]'));
    assert.match(document.querySelectorAll(".contributorSearchContainer")[role === "chairsTitle" ? 1 : 0].querySelector(".contributorChip").textContent, new RegExp(name));
    await React.act(() => new Promise(resolve => setTimeout(resolve, 220)));
  }
  await click(document.querySelector(".contributorFieldHeading").closest(".editSection").querySelector(".captionsButtonGroup .saveCaptionsBtn"));
  assert.deepEqual(saved.at(-1), { speakers: ["Ada Example"], chairs: ["Grace Example"] });
});
