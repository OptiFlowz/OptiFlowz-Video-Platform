const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { JSDOM } = require('jsdom');
const React = require('react');
const { act } = React;
const { createRoot, hydrateRoot } = require('react-dom/client');
const { renderToString } = require('react-dom/server');
const { useQuery, useQueryClient, QueryClient, QueryClientProvider } = require('@tanstack/react-query');
const project = path.resolve(__dirname, '..');

// Exercise the actual TS/TSX modules using Node's test runner and a local DOM.
function modules(mocks = {}) {
  const defaultEnv = { __esModule: true, env: { apiBaseUrl: 'https://api.example', siteUrl: 'https://app.example' } };
  const cache = new Map();
  function load(file) {
    file = path.resolve(project, file);
    if (!path.extname(file)) file += fs.existsSync(`${file}.ts`) ? '.ts' : '.tsx';
    if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} }; cache.set(file, mod);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const localRequire = name => {
      if (Object.hasOwn(mocks, name)) return { __esModule: true, ...mocks[name] };
      if (name === '~/env' || name === './env' || name === '../env') return defaultEnv;
      if (name.endsWith('.css') || /\.(webp|png)$/.test(name)) return {};
      if (name.startsWith('~/')) return load(path.join(project, 'app', name.slice(2)));
      if (name.startsWith('.')) return load(path.resolve(path.dirname(file), name));
      return require(name);
    };
    new Function('require', 'module', 'exports', code)(localRequire, mod, mod.exports);
    return mod.exports;
  }
  return load;
}

function dom(t) {
  require("@tanstack/react-query").onlineManager.setOnline(true);
  const instance = new JSDOM('<!doctype html><html><head><style>.expandableDescriptionContent { line-height: 20px }</style></head><body><div id="root"></div></body></html>', { url: 'https://app.example/', pretendToBeVisual: true });
  const descriptors = new Map();
  const globals = ['window', 'Image', 'getComputedStyle', 'document', 'navigator', 'localStorage', 'sessionStorage', 'Event', 'CustomEvent', 'StorageEvent', 'HTMLElement', 'Element', 'HTMLAnchorElement', 'customElements', 'requestAnimationFrame', 'cancelAnimationFrame'];
  for (const key of globals) {
    descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value: instance.window[key], writable: true, configurable: true });
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  t.after(async () => {
    const mountedRoot = instance.window.document.getElementById("root")?.mountedRoot;
    if (mountedRoot) await act(async () => mountedRoot.unmount());
    instance.window.close();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });
  return document.getElementById('root');
}
const session = token => ({ token, user: { id: token, full_name: token, email: `${token}@example.invalid`, image_url: '', roles: [] } });
const waitForUpdates = () => act(() => new Promise(resolve => setTimeout(resolve, 25)));
const identity = ({ children }) => children;
const i18n = { useI18n: () => ({ t: (key, params) => `${key}${params ? JSON.stringify(params) : ''}` }), I18nProvider: identity };

for (const view of ['chapters', 'transcript']) {
  test(`${view} follow button disappears on manual return to playback without jumping, and resumes at the next row`, async t => {
    const container = dom(t);
    const previousKeyboardEvent = Object.getOwnPropertyDescriptor(globalThis, 'KeyboardEvent');
    globalThis.KeyboardEvent = window.KeyboardEvent;
    t.after(() => {
      if (previousKeyboardEvent) Object.defineProperty(globalThis, 'KeyboardEvent', previousKeyboardEvent);
      else delete globalThis.KeyboardEvent;
    });
    window.matchMedia = () => ({ matches: true });
    const scrolls = [];
    let rowHeight = 80;
    window.HTMLElement.prototype.getBoundingClientRect = function () {
      const holder = this.closest('.similar');
      const rows = holder ? [...holder.querySelectorAll('.chapterCard')] : [];
      const index = rows.indexOf(this);
      const top = index < 0 ? 100 : 100 + index * 100 - holder.scrollTop;
      const height = index < 0 ? 200 : rowHeight;
      return { top, bottom: top + height, left: 0, right: 400, width: 400, height };
    };
    window.HTMLElement.prototype.scrollTo = function (options) {
      this.scrollTop = Math.max(0, options.top ?? this.scrollTop);
      scrolls.push(options);
    };
    const load = modules({
      '~/i18n': i18n,
      '~/constants': {},
      '~/functions': { getToken: () => '', formatDuration: seconds => String(seconds) },
      './playerSheet': { default: ({ children, header, onClose }) => React.createElement('div', { className: 'playerSheet' }, header(onClose), children) },
      '../notes/notesPanel': { default: () => null },
      './transcript': {
        useTranscriptAvailable: () => true,
        TRANSCRIPT_EVENT: 'test:transcript',
        TRANSCRIPT_REQUEST_EVENT: 'test:request-transcript',
      },
    });
    const VideoChapters = load('app/components/playPage/playerCollection/videoChapters.tsx').default;
    const chapters = Array.from({ length: 6 }, (_, index) => ({ title: `Chapter ${index}`, startTime: index * 10 }));
    const root = createRoot(container); container.mountedRoot = root;
    await act(async () => root.render(React.createElement(VideoChapters, {
      props: { id: 'video', chapters, duration_seconds: 60 }, initialView: view, onClose() {},
    })));
    if (view === 'transcript') await act(async () => window.dispatchEvent(new CustomEvent('test:transcript', {
      detail: { videoId: 'video', cues: chapters.map((chapter, index) => ({ id: String(index), startTime: chapter.startTime, endTime: chapter.startTime + 10, text: chapter.title })) },
    })));
    const holder = container.querySelector('.similar');
    const followButton = () => container.querySelector('.sheetFollowButton');
    const time = seconds => act(async () => window.dispatchEvent(new CustomEvent('player:time', { detail: { seconds } })));
    const scroll = top => act(async () => { holder.scrollTop = top; holder.dispatchEvent(new Event('scroll')); });
    await time(25);
    assert.equal(holder.scrollTop, 185);
    const activeTab = () => container.querySelector('[role="tab"][aria-selected="true"]');
    const clickActiveTab = () => act(async () => {
      activeTab().dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
      activeTab().click();
    });
    const beforeActiveTab = scrolls.length;
    await clickActiveTab();
    assert.equal(holder.scrollTop, 185, 'Clicking the active tab keeps the scroll position');
    assert.equal(scrolls.length, beforeActiveTab, 'An active tab does not stop or restart automatic scrolling');
    assert.equal(followButton(), null);
    await act(async () => holder.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true })));
    assert.equal(followButton(), null, 'Interacting with a visible active row does not show the button');
    await scroll(0);
    assert.ok(followButton(), 'Scrolling away pauses following');
    await time(35);
    assert.equal(holder.scrollTop, 0, 'Playback must not pull the user away from browsing');
    await scroll(120);
    assert.ok(followButton(), 'A sliver of the active row is not enough to resume');
    const beforePausedTab = scrolls.length;
    await clickActiveTab();
    assert.equal(holder.scrollTop, 120, 'Clicking the active tab also preserves a manual browsing position');
    assert.equal(scrolls.length, beforePausedTab);
    assert.ok(followButton(), 'An active tab does not restart following while paused');
    const beforeReturn = scrolls.length;
    await scroll(200);
    assert.equal(followButton(), null, 'Manual return to the active row hides the button');
    assert.equal(holder.scrollTop, 200, 'Keep the position the user chose');
    assert.equal(scrolls.length, beforeReturn, 'Do not start another programmatic scroll on return');
    await scroll(0);
    assert.ok(followButton(), 'A continuing scrollbar drag can leave the active row again');
    await scroll(200);
    await time(45);
    assert.equal(holder.scrollTop, 385, 'Automatic following resumes when playback reaches the next row');
    assert.equal(followButton(), null, 'Programmatic following must not pause itself');
    await act(async () => holder.dispatchEvent(new window.WheelEvent('wheel', { bubbles: true, deltaY: -200 })));
    await scroll(0);
    assert.ok(followButton());
    rowHeight = 280;
    await scroll(450);
    assert.equal(followButton(), null, 'A row taller than the viewport resumes when it fills the viewport');
    await scroll(0);
    assert.ok(followButton());
    await act(async () => followButton().click());
    assert.equal(followButton(), null);
    assert.equal(holder.scrollTop, 385, 'The explicit Follow playback action still aligns the active row');
    await act(async () => [...container.querySelectorAll('[role="tab"]')].find(tab => tab.textContent === 'myNotes').click());
    holder.scrollTop = 40;
    const beforeNotesTab = scrolls.length;
    await clickActiveTab();
    assert.equal(holder.scrollTop, 40, 'Clicking the active notes tab also preserves its position');
    assert.equal(scrolls.length, beforeNotesTab);
  });
}

test('VideoChapters skips ChapterCard re-renders on intra-chapter player:time ticks', async t => {
  const container = dom(t);
  window.matchMedia = () => ({ matches: false });
  window.HTMLElement.prototype.scrollTo = () => {};
  const cardRenders = new Map();
  const SpyChapterCard = React.memo(({ props, isActive }) => {
    cardRenders.set(props.title, (cardRenders.get(props.title) ?? 0) + 1);
    return React.createElement('div', { className: `chapterCard ${isActive ? 'active' : ''}` }, props.title);
  });
  const load = modules({
    '~/i18n': i18n,
    '~/constants': {},
    '~/functions': { getToken: () => '', formatDuration: s => String(s) },
    './chapterCard': { default: SpyChapterCard },
    './playerSheet': { default: ({ children, header, onClose }) => React.createElement('div', { className: 'playerSheet' }, header(onClose), children) },
    '../notes/notesPanel': { default: () => null },
    './transcript': { TRANSCRIPT_EVENT: 'player:transcript', TRANSCRIPT_REQUEST_EVENT: 'player:transcript-request', parseVttTranscript: () => [], useTranscriptAvailable: () => false },
  });
  const VideoChapters = load('app/components/playPage/playerCollection/videoChapters.tsx').default;
  const root = createRoot(container); container.mountedRoot = root;
  const chapters = [{ title: 'Intro', startTime: 0 }, { title: 'Part 2', startTime: 60 }, { title: 'Part 3', startTime: 120 }];
  await act(async () => root.render(React.createElement(VideoChapters, { props: { id: 'v1', duration_seconds: 180, chapters }, onClose: () => {} })));
  assert.deepEqual([...cardRenders.values()], [1, 1, 1]);
  for (const seconds of [1, 5, 10, 25, 59.5]) {
    await act(async () => window.dispatchEvent(new CustomEvent('player:time', { detail: { seconds } })));
  }
  assert.deepEqual([...cardRenders.values()], [1, 1, 1], 'intra-chapter timeupdate ticks must not re-render any ChapterCard');
  await act(async () => window.dispatchEvent(new CustomEvent('player:time', { detail: { seconds: 61 } })));
  assert.deepEqual([...cardRenders.values()], [2, 2, 1], 'only the old and new active chapters should re-render on transition');
});

for (const kind of ['video', 'playlist']) {
  test(`editor ${kind} deletion respects permissions, confirmation, failures and pending requests`, async t => {
    const container = dom(t);
    let allowed = false;
    let confirmed = false;
    let confirmations = 0;
    let respond = async () => ({ success: false });
    const requests = [];
    const navigations = [];
    const invalidations = [];
    const load = modules({
      '~/i18n': i18n,
      '~/authorization/authorization': { useAuthorization: () => ({ canAny: () => allowed }) },
      '~/functions': { getToken: () => 'editor-token' },
      '~/constants': { DeleteSVG: React.createElement('svg') },
      '~/API': { fetchFn: async request => { requests.push(request); return respond(); } },
      'react-router': { useNavigate: () => (...args) => navigations.push(args) },
      '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries: options => { invalidations.push(options); return Promise.resolve(); } }) },
      '~/components/confirmPopup/useConfirm': {
        useConfirm: () => ({
          confirm: async options => {
            confirmations++;
            assert.match(options.title, /Saved title/);
            return confirmed;
          },
          dialogProps: { open: false },
        }),
      },
      '~/components/confirmPopup/confirmDialog': { ConfirmDialog: () => null },
    });
    const { EditorHeader } = load('app/components/shared/editorHeader.tsx');
    const root = createRoot(container); container.mountedRoot = root;
    const render = disabled => act(async () => root.render(React.createElement(EditorHeader, {
      kind, id: 'item-1', resourceTitle: 'Saved title', heading: 'Edit', disabled,
    }, 'Details')));
    const click = () => act(async () => container.querySelector('button').click());

    await render(false);
    assert.equal(container.querySelector('button'), null);
    allowed = true;
    await render(true);
    await click();
    assert.equal(confirmations, 0);
    await render(false);
    await click();
    assert.equal(confirmations, 1);
    assert.equal(requests.length, 0, 'cancelling must not delete');

    confirmed = true;
    await click();
    assert.equal(navigations.length, 0);
    assert.ok(container.querySelector('[role="alert"]'));
    respond = async () => { throw new Error('Network unavailable'); };
    await click();
    assert.equal(navigations.length, 0);
    assert.equal(invalidations.length, 0);
    assert.equal(container.querySelector('button').disabled, false, 'failure permits retry');

    let finish;
    respond = () => new Promise(resolve => { finish = resolve; });
    const count = requests.length;
    await act(async () => {
      container.querySelector('button').click();
      container.querySelector('button').click();
    });
    assert.equal(requests.length, count + 1, 'double click sends one request');
    assert.equal(container.querySelector('button').disabled, true);
    const request = requests.at(-1);
    assert.equal(request.route, kind === 'video' ? 'api/video-moderation/video/item-1' : 'api/playlists-moderation/playlist/item-1');
    assert.equal(request.options.method, 'DELETE');
    assert.equal(request.options.headers.Authorization, 'Bearer editor-token');
    await act(async () => finish({ success: true }));
    const list = kind === 'video' ? 'my-videos' : 'my-playlists';
    assert.deepEqual(invalidations, [{ queryKey: [list] }]);
    assert.deepEqual(navigations, [[`/${list}`, { replace: true }]]);
    assert.equal(container.querySelector('[role="alert"]'), null);
  });
}

test('timeline storyboards use the storyboard credential and follow token/video changes', () => {
  const { getPlaybackStoryboardUrl } = modules({
    '~/API': { fetchFn: () => {} },
    '~/functions': { getToken: () => 'user' },
  })('app/components/playback/useVideoPlayback.ts');
  const playback = { mux_playback_id: 'video-1', playback_policy: 'signed', tokens: { playback: 'video-token', thumbnail: 'image-token', storyboard: 'storyboard-token' } };
  const url = new URL(getPlaybackStoryboardUrl(playback));
  assert.equal(url.origin, 'https://image.mux.com');
  assert.equal(url.pathname, '/video-1/storyboard.vtt');
  assert.equal(url.searchParams.get('token'), 'storyboard-token');
  assert.equal(url.searchParams.get('format'), 'webp');
  const refreshed = new URL(getPlaybackStoryboardUrl({ ...playback, mux_playback_id: 'video-2', tokens: { storyboard: 'renewed-token' } }));
  assert.equal(refreshed.pathname, '/video-2/storyboard.vtt');
  assert.equal(refreshed.searchParams.get('token'), 'renewed-token');
  assert.equal(getPlaybackStoryboardUrl({ ...playback, tokens: {} }), undefined);
  assert.equal(getPlaybackStoryboardUrl(undefined), undefined);
  assert.equal(new URL(getPlaybackStoryboardUrl({ ...playback, playback_policy: 'public', tokens: {} })).searchParams.has('token'), false);
});

test('search params decode once on refresh and navigation, preserving literal percent signs', async t => {
  const container = dom(t);
  let pathname = '/search/Where%20The%20Trade%20Winds%20Blow';
  let params = { searchValue: ['Where%20The%20Trade%20Winds%20Blow'] };
  const { useParams } = modules({
    'next/navigation': { useParams: () => params, usePathname: () => pathname },
    'next/link': { default: identity },
  })('next/react-router.tsx');
  const Consumer = () => React.createElement('output', null, useParams().searchValue);
  const root = createRoot(container); container.mountedRoot = root;
  const render = () => act(async () => root.render(React.createElement(Consumer)));
  await render();
  assert.equal(container.textContent, 'Where The Trade Winds Blow');
  params = { searchValue: ['Where The Trade Winds Blow'] };
  await render();
  assert.equal(container.textContent, 'Where The Trade Winds Blow');
  for (const term of ['100% ready', 'literal %20', 'Šta & kako/a+b?', 'two  spaces']) {
    pathname = `/search/${encodeURIComponent(term)}`;
    params = { searchValue: [term] };
    await render();
    assert.equal(container.textContent, term);
  }
  pathname = '/search/bad%ZZ';
  await render();
  assert.equal(container.textContent, 'bad%ZZ');
});

test('redirects retain internal paths and reject executable, external and normalized protocol-relative URLs', () => {
  const { safeRedirect } = modules()('app/auth/safeRedirect.ts');
  for (const value of ['javascript:alert(1)', 'https://evil.example', '//evil.example', '/\\evil.example', '/%2fexample', '/a/..//evil.example', '/%0a/evil', '/a/../%2fexample', '/%zz']) {
    assert.equal(safeRedirect(value), '/', value);
  }
  assert.equal(safeRedirect('/playlist/123?next=%2Fvideo%2F456#description'), '/playlist/123?next=%2Fvideo%2F456#description');
  assert.equal(safeRedirect('/search/a%20b'), '/search/a%20b');
});

test('session-only login supports profile updates and never creates a remembered session', t => {
  dom(t);
  const auth = modules()('app/auth/session.ts');
  auth.saveSession(session('A'), false);
  // Storage formatting must not determine which storage gets the update.
  sessionStorage.setItem('user', JSON.stringify(session('A'), null, 2));
  auth.updateStoredProfile({ ...session('A').user, image_url: '/new-image' }, 'A');
  assert.equal(auth.getStoredUser().user.image_url, '/new-image');
  assert.equal(localStorage.getItem('user'), null);
  auth.saveSession(session('B'), true);
  auth.updateStoredProfile(session('A').user, 'A');
  assert.equal(auth.getToken(), 'B');
  assert.equal(auth.getStoredUser().user.id, 'B');
  assert.equal(sessionStorage.getItem('user'), null);
});

test('session changes notify consumers and logout preserves language and privacy choices', t => {
  dom(t);
  const auth = modules()('app/auth/session.ts');
  localStorage.setItem('platformLanguage', 'sr');
  localStorage.setItem('privacyPreferences', 'kept');
  let notifications = 0;
  const unsubscribe = auth.subscribeToSession(() => notifications++);
  auth.saveSession(session('A'), true);
  auth.clearSession();
  window.dispatchEvent(new StorageEvent('storage', { key: 'user' }));
  assert.equal(notifications, 3);
  assert.equal(auth.getToken(), null);
  assert.equal(localStorage.getItem('platformLanguage'), 'sr');
  assert.equal(localStorage.getItem('privacyPreferences'), 'kept');
  unsubscribe();
});

test('invalid stored data cannot impersonate a session or hide a valid remembered session', t => {
  dom(t);
  const auth = modules()('app/auth/session.ts');
  sessionStorage.setItem('user', 'broken');
  localStorage.setItem('user', JSON.stringify(session('A')));
  assert.equal(auth.getToken(), 'A');
  localStorage.setItem('user', JSON.stringify({ user: { id: 'A' } }));
  assert.equal(auth.getStoredUser(), null);
});

test('OAuth requires a matching, fresh, single-use browser transaction and preserves return path', t => {
  dom(t);
  const oauth = modules()('app/auth/googleOAuth.ts');
  assert.equal(oauth.consumeGoogleAttempt('/login'), null);
  const first = oauth.startGoogleAttempt('/video/123?t=42', false);
  assert.match(first, /^[a-f\d]{64}$/);
  assert.equal(oauth.consumeGoogleAttempt('wrong'), null);
  const valid = oauth.consumeGoogleAttempt(first);
  assert.equal(valid.redirect, '/video/123?t=42');
  assert.equal(valid.remember, false);
  assert.equal(oauth.consumeGoogleAttempt(first), null);
  const second = oauth.startGoogleAttempt('//evil.example', true);
  assert.notEqual(second, first);
  assert.equal(oauth.consumeGoogleAttempt(second).redirect, '/');
  const expired = oauth.startGoogleAttempt('/', true);
  const record = JSON.parse(sessionStorage.getItem('optiflowz-google-attempt'));
  record.createdAt -= 11 * 60 * 1000;
  sessionStorage.setItem('optiflowz-google-attempt', JSON.stringify(record));
  assert.equal(oauth.consumeGoogleAttempt(expired), null);
});

test('HTTP 503 is unhealthy; successful health and aborted requests are handled', async t => {
  dom(t);
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const { checkServerReachability } = modules({ './env': { env: { apiBaseUrl: 'https://api.example' } } })('app/serverReachability.ts');
  globalThis.fetch = async () => new Response('', { status: 503 });
  assert.equal(await checkServerReachability(), false);
  globalThis.fetch = async () => new Response('{}', { status: 200 });
  assert.equal(await checkServerReachability(), true);
  globalThis.fetch = async (_url, { signal }) => { signal.throwIfAborted(); throw new Error('offline'); };
  const controller = new AbortController(); controller.abort();
  assert.equal(await checkServerReachability(controller.signal), false);
  assert.equal(await checkServerReachability(), false);
});

test('late 401 cannot clear a newer session, while an expired current token is cleared', async t => {
  dom(t);
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => new Response('not-json', { status: 401 });
  const load = modules({ './env': { env: { apiBaseUrl: 'https://api.example' } } });
  const auth = load('app/auth/session.ts');
  const { fetchFn } = load('app/API.ts');
  auth.saveSession(session('B'), false);
  await assert.rejects(fetchFn({ route: 'api/private', options: { headers: { Authorization: 'Bearer A' } } }), error => error.status === 401);
  assert.equal(auth.getToken(), 'B');
  window.history.replaceState(null, '', '/login');
  await assert.rejects(fetchFn({ route: 'api/private', options: { headers: { Authorization: 'Bearer B' } } }), error => error.status === 401);
  assert.equal(auth.getToken(), null);
});

test('API unauthorized handling is global, preserves return URLs and avoids login loops or stale redirects', async t => {
  const originalFetch = globalThis.fetch;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else delete globalThis.window;
  });
  for (const scenario of [
    { name: 'anonymous arbitrary endpoint', token: null, status: 401, redirect: true },
    { name: 'expired session', token: 'A', bearer: 'A', status: 401, redirect: true },
    { name: 'raw PDF endpoint', token: null, status: 401, raw: true, redirect: true },
    { name: 'invalid login credentials', token: null, status: 401, login: true },
    { name: 'forbidden is not unauthenticated', token: 'A', bearer: 'A', status: 403 },
    { name: 'old authenticated request', token: 'A', bearer: 'A', nextToken: 'B', status: 401 },
    { name: 'anonymous request completed after login', token: null, nextToken: 'B', status: 401 },
  ]) {
    await t.test(scenario.name, async () => {
      let token = scenario.token;
      let clears = 0;
      let redirecting = false;
      const navigations = [];
      const pathname = scenario.login ? '/login' : '/account';
      Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: {
        pathname, search: '?section=settings', hash: '#preferences',
        replace: target => navigations.push(target),
      } } });
      globalThis.fetch = async () => {
        if ('nextToken' in scenario) token = scenario.nextToken;
        return new Response('not-json', { status: scenario.status });
      };
      const load = modules({
        './env': { env: { apiBaseUrl: 'https://api.example' } },
        './auth/session': {
          getToken: () => token, clearSession: () => { token = null; clears++; },
          redirectToLogin: target => {
            if (redirecting) return;
            redirecting = true; token = null; clears++;
            navigations.push(`/login?redirect=${encodeURIComponent(target)}`);
          },
        },
      });
      const { fetchFn, fetchApiResponse } = load('app/API.ts');
      const options = scenario.bearer ? { headers: { Authorization: `Bearer ${scenario.bearer}` } } : {};
      const request = () => scenario.raw
        ? fetchApiResponse('https://api.example/api/reports/export.pdf', options)
        : fetchFn({ route: 'api/arbitrary-resource', options });
      await assert.rejects(request(), error => error.status === scenario.status);
      assert.deepEqual(navigations, scenario.redirect ? ['/login?redirect=%2Faccount%3Fsection%3Dsettings%23preferences'] : []);
      assert.equal(token, scenario.redirect ? null : (scenario.nextToken ?? scenario.token));
      assert.equal(clears, scenario.redirect ? 1 : 0);
      if (scenario.redirect) {
        await assert.rejects(request(), error => error.status === 401);
        assert.equal(navigations.length, 1, 'parallel/retried failures must not trigger multiple navigations');
      }
    });
  }
});

for (const mode of ['anonymous401', 'expired401', 'logout']) {
  test(`login transition hides outgoing errors without remounting the page: ${mode}`, async t => {
    const container = dom(t);
    const realWindow = window;
    const navigations = [];
    globalThis.window = new Proxy(realWindow, {
      get(target, key) {
        if (key === 'location') return { pathname: '/account', search: '?tab=videos', hash: '', replace: url => navigations.push(url) };
        const value = Reflect.get(target, key, target);
        return ['addEventListener', 'removeEventListener', 'dispatchEvent'].includes(key) ? value.bind(target) : value;
      },
    });
    const originalFetch = globalThis.fetch;
    t.after(() => { globalThis.fetch = originalFetch; });
    let respond;
    globalThis.fetch = () => new Promise(resolve => { respond = resolve; });
    const load = modules({ './env': { env: { apiBaseUrl: 'https://api.example' } } });
    const auth = load('app/auth/session.ts');
    const { fetchFn } = load('app/API.ts');
    const Boundary = load('app/auth/sessionBoundary.tsx').default;
    if (mode !== 'anonymous401') auth.saveSession(session('A'), false);
    let mounts = 0;
    const renders = [];
    function Page() {
      React.useEffect(() => { mounts++; }, []);
      const query = useQuery({ queryKey: ['protected-resource'], retry: false,
        queryFn: () => fetchFn({ route: 'api/anything', options: { headers: auth.getToken() ? { Authorization: `Bearer ${auth.getToken()}` } : {} } }),
      });
      const text = query.isError ? 'RED ERROR' : 'Outgoing page';
      renders.push(text);
      return React.createElement('p', null, text);
    }
    const root = createRoot(container); container.mountedRoot = root;
    await act(async () => root.render(React.createElement(Boundary, null, React.createElement(Page))));
    assert.equal(container.textContent, 'Outgoing page');
    if (mode === 'logout') await act(async () => auth.redirectToLogin());
    await act(async () => respond(new Response('unauthorized', { status: 401 })));
    await waitForUpdates();
    assert.ok(container.querySelector('.loader'));
    assert.equal(renders.includes('RED ERROR'), false);
    assert.equal(mounts, 1, 'do not remount the old page as an anonymous session');
    assert.equal(auth.getToken(), null);
    assert.deepEqual(navigations, [mode === 'logout' ? '/login' : '/login?redirect=%2Faccount%3Ftab%3Dvideos']);
    await act(async () => root.unmount());
    container.mountedRoot = null;
    globalThis.window = realWindow;
    await waitForUpdates();
  });
}

test('switching accounts replaces legacy caches, aborts in-flight work and resets component state', async t => {
  const container = dom(t);
  const load = modules();
  const auth = load('app/auth/session.ts');
  const Boundary = load('app/auth/sessionBoundary.tsx').default;
  const clients = new Map();
  const cancelled = new Set();
  let mountCount = 0;
  function Consumer() {
    const token = auth.getToken();
    const client = useQueryClient(); clients.set(token, client);
    const [mount] = React.useState(() => ++mountCount);
    const result = useQuery({ queryKey: ['legacy-private-list'], queryFn: async () => token, refetchOnMount: false, staleTime: Infinity });
    useQuery({ queryKey: ['in-flight'], queryFn: ({ signal }) => new Promise(() => signal.addEventListener('abort', () => cancelled.add(token))) });
    return React.createElement('p', { 'data-mount': mount }, result.data ?? 'loading');
  }
  auth.saveSession(session('A'), true);
  const root = createRoot(container);
  container.mountedRoot = root;
  await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(Boundary, null, React.createElement(Consumer)))));
  await waitForUpdates();
  assert.equal(container.textContent, 'A');
  const firstNode = container.querySelector('p');
  await act(async () => { auth.clearSession(); auth.saveSession(session('B'), false); });
  await waitForUpdates();
  assert.equal(container.textContent, 'B');
  assert.notEqual(container.querySelector('p'), firstNode);
  assert.notEqual(clients.get('A'), clients.get('B'));
  assert.equal(clients.get('A').getQueryCache().getAll().length, 0);
  assert.ok(cancelled.has('A'));
  await act(async () => root.unmount());
  container.mountedRoot = null;
  await waitForUpdates(); // Drain cancellation notifications before removing the test DOM.
});

test('hydrating a stored session preserves SSR DOM nodes and mounts once, then remounts on account switch', async t => {
  const load = modules();
  const auth = load('app/auth/session.ts');
  const Boundary = load('app/auth/sessionBoundary.tsx').default;
  let mounts = 0;
  let queryCalls = 0;
  function Consumer() {
    const token = auth.getToken();
    React.useEffect(() => { mounts++; }, []);
    const result = useQuery({
      queryKey: ['legacy-private-list'],
      queryFn: async () => { queryCalls++; return token ?? 'anonymous'; },
      staleTime: Infinity,
    });
    return React.createElement('p', { 'data-shell': 'hero' }, result.data ?? 'ssr-shell');
  }
  const html = renderToString(React.createElement(Boundary, null, React.createElement(Consumer)));
  const container = dom(t);
  container.innerHTML = html;
  const ssrNode = container.querySelector('[data-shell="hero"]');
  auth.saveSession(session('A'), true);
  const errors = [];
  let root;
  await act(async () => {
    root = hydrateRoot(container, React.createElement(Boundary, null, React.createElement(Consumer)), {
      onRecoverableError: error => errors.push(error),
    });
    container.mountedRoot = root;
  });
  await waitForUpdates();
  assert.deepEqual(errors, []);
  assert.equal(container.querySelector('[data-shell="hero"]'), ssrNode, 'hydration must preserve SSR DOM nodes for a stored session');
  assert.equal(mounts, 1, 'hydration must mount providers and page once');
  assert.equal(queryCalls, 1, 'initial query must not be cancelled and refired during hydration');
  assert.equal(container.textContent, 'A');
  await act(async () => { auth.clearSession(); auth.saveSession(session('B'), false); });
  await waitForUpdates();
  assert.notEqual(container.querySelector('[data-shell="hero"]'), ssrNode, 'real account switch must remount the tree');
  assert.equal(mounts, 2);
  assert.equal(container.textContent, 'B');
  await act(async () => root.unmount());
  container.mountedRoot = null;
  await waitForUpdates();
});

test('connection failures and retry keep the active form mounted with its draft', async t => {
  const container = dom(t);
  let healthy = true;
  const load = modules({
    '~/authorization/authorization': { AuthorizationProvider: identity },
    '~/components/loaders/pageLoader': { default: () => null },
    '~/context': { CurrentNavProvider: identity },
    '~/i18n': i18n,
    '~/components/authPrompt/loginRequiredModal': { LoginRequiredHost: () => null },
    '~/serverReachability': { checkServerReachability: async () => healthy },
    '~/components/persistentVideo/persistentVideoProvider': { default: identity },
    '~/privacy/privacyPreferences': { PrivacyPreferencesProvider: identity },
    '~/components/uploadPage/uploadSession': { UploadSessionProvider: identity },
  });
  const Providers = load('app/providers.tsx').default;
  const root = createRoot(container);
  container.mountedRoot = root;
  await act(async () => root.render(React.createElement(Providers, null, React.createElement('input', { defaultValue: 'draft title' }))));
  const input = container.querySelector('input'); input.value = 'unsaved work';
  healthy = false;
  await act(async () => window.dispatchEvent(new Event('offline')));
  assert.equal(container.querySelector('input'), input);
  assert.equal(input.value, 'unsaved work');
  assert.match(container.textContent, /connectionInterrupted/);
  healthy = true;
  await act(async () => container.querySelector('button').click());
  assert.equal(container.querySelector('input'), input);
  assert.equal(input.value, 'unsaved work');
  assert.equal(container.querySelector('[role="status"]'), null);
});

test('SessionBoundary configures QueryClient defaults and ConnectionStatus pauses health polling when hidden', async t => {
  const container = dom(t);
  let checks = 0;
  let intervalCallback = null;
  let visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  window.setInterval = callback => { intervalCallback = callback; return 1; };
  window.clearInterval = () => { intervalCallback = null; };
  const load = modules({
    '~/authorization/authorization': { AuthorizationProvider: identity },
    '~/components/loaders/pageLoader': { default: () => null },
    '~/context': { CurrentNavProvider: identity },
    '~/i18n': i18n,
    '~/components/authPrompt/loginRequiredModal': { LoginRequiredHost: () => null },
    '~/serverReachability': { checkServerReachability: async () => { checks++; return true; } },
    '~/components/persistentVideo/persistentVideoProvider': { default: identity },
    '~/privacy/privacyPreferences': { PrivacyPreferencesProvider: identity },
    '~/components/uploadPage/uploadSession': { UploadSessionProvider: identity },
  });
  const Providers = load('app/providers.tsx').default;
  let capturedDefaults;
  function Inspector() {
    capturedDefaults = useQueryClient().getDefaultOptions().queries;
    return null;
  }
  const root = createRoot(container);
  container.mountedRoot = root;
  await act(async () => root.render(React.createElement(Providers, null, React.createElement(Inspector))));
  assert.equal(capturedDefaults.staleTime, 30_000);
  assert.equal(capturedDefaults.refetchOnWindowFocus, false);
  assert.equal(checks, 1, 'initial health check runs immediately');
  visibility = 'hidden';
  await act(async () => intervalCallback?.());
  assert.equal(checks, 1, 'polling skips while tab is hidden');
  visibility = 'visible';
  await act(async () => intervalCallback?.());
  assert.equal(checks, 2, 'polling resumes when tab is visible');
});

test('unknown-total pagination allows the next page without pretending to know a total', async t => {
  const container = dom(t);
  const Pagination = modules({ '~/i18n': i18n, '~/components/customSelect/customSelect': { default: () => null } })('app/components/library/pagination.tsx').default;
  const pages = [];
  const root = createRoot(container);
  container.mountedRoot = root;
  const props = { page: 1, limit: 20, itemCount: 20, hasNextPage: true, label: 'Videos', onPageChange: page => pages.push(page), onLimitChange: () => {} };
  await act(async () => root.render(React.createElement(Pagination, props)));
  assert.equal(container.querySelector('[aria-label="previous"]').disabled, true);
  assert.equal(container.querySelector('[aria-label="next"]').disabled, false);
  await act(async () => container.querySelector('[aria-label="next"]').click());
  assert.deepEqual(pages, [2]);
  await act(async () => root.render(React.createElement(Pagination, { ...props, page: 2, itemCount: 3, hasNextPage: false })));
  assert.equal(container.querySelector('[aria-label="previous"]').disabled, false);
  assert.equal(container.querySelector('[aria-label="next"]').disabled, true);
  assert.match(container.querySelector('[role="status"]').textContent, /"start":21,"end":23/);
});

test('a chapter title containing HTML is displayed literally', t => {
  dom(t);
  const source = fs.readFileSync(path.join(project, 'app/components/playPage/playerCollection/optiflowzTheme/dist/media-theme.js'), 'utf8');
  const start = source.indexOf('class MediaCurrentChapter extends HTMLElement');
  const end = source.indexOf("if (globalThis.customElements", start);
  const Chapter = new Function(source.slice(start, end) + "\nreturn MediaCurrentChapter;")();
  customElements.define("media-current-chapter", Chapter);
  const outer = document.createElement('media-controller');
  const title = '<img src=x onerror="alert(1)">';
  const control = document.createElement('div');
  const chapter = document.createElement('media-current-chapter');
  chapter.append(document.createElement('p')); control.append(chapter); outer.append(control); document.body.append(outer);
  chapter.mediaChaptersCues = [{ startTime: 0, endTime: 10, text: title }];
  chapter.mediaCurrentTime = 1;
  assert.equal(chapter.querySelector('p').textContent, `1/1 ${title}`);
  assert.equal(chapter.querySelector('img'), null);
});

test('watch history retains numbered pagination and shows only the selected page', async t => {
  const container = dom(t);
  const requests = [];
  const load = modules({
    '~/i18n': i18n,
    '~/functions': { getToken: () => 'user' },
    'react-router': { useParams: () => ({ type: '4' }) },
    'next/navigation': { useRouter: () => ({ replace: () => {} }) },
    '~/privacy/privacyPreferences': { usePrivacyPreferences: () => ({ preferences: { personalization: true }, openPreferences: () => {} }) },
    '~/components/customSelect/customSelect': { default: () => null },
    '../itemSlider/item': { default: ({ props }) => React.createElement('p', { 'data-video': props.id }, props.title) },
    '~/API': { fetchFn: async ({ route }) => {
      const params = new URL(route, 'https://api.example/').searchParams;
      const page = Number(params.get('page')); const limit = Number(params.get('limit'));
      requests.push({ page, limit });
      return { videos: Array.from({ length: page === 1 ? 20 : 3 }, (_, index) => ({ id: `${page}-${index}`, title: `Video ${page}-${index}` })), pagination: { page, limit } };
    } },
  });
  const Page = load('app/components/videosPage/videosPage.tsx').default;
  const client = new QueryClient();
  const root = createRoot(container); container.mountedRoot = root;
  t.after(() => client.clear());
  await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page))));
  await waitForUpdates();
  assert.equal(container.querySelectorAll('[data-video]').length, 20);
  await act(async () => container.querySelector('[aria-label="next"]').click());
  await waitForUpdates();
  assert.equal(container.querySelectorAll('[data-video]').length, 3);
  assert.equal(container.querySelector('[data-video="1-0"]'), null);
  assert.deepEqual(requests, [{ page: 1, limit: 20 }, { page: 2, limit: 20 }]);
});

test('playlist description can be expanded and collapsed repeatedly without losing its control', async t => {
  const container = dom(t);
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return this.classList.contains('expandableDescriptionContent') ? 100 : 0; } });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return this.classList.contains('open') ? 100 : 40; } });
  const load = modules({
    '~/i18n': i18n,
    '~/authorization/authorization': { useAuthorization: () => ({ can: () => true }) },
    '~/functions': { getToken: () => null, formatDescription: value => value },
    'react-router': { useParams: () => ({ id: 'playlist-1' }) },
    '~/constants': { BookmarkSVG: null, PlaySVG: null, ShareSVG: null },
    '~/env': { env: { siteUrl: 'https://app.example' } },
    '../itemSlider/item': { default: () => null },
    '~/API': { fetchFn: async ({ route }) => route.includes('/videos?') ? { videos: [] } : { playlist: { id: 'playlist-1', title: 'Playlist', description: 'A long description that should be collapsible.', video_count: 0 } } },
  });
  const Page = load('app/components/playlistPage/playlistPage.tsx').default;
  const client = new QueryClient();
  const root = createRoot(container); container.mountedRoot = root;
  t.after(() => client.clear());
  await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page))));
  await waitForUpdates();
  const control = container.querySelector('.expandableDescriptionToggle');
  assert.ok(control);
  assert.equal(control.getAttribute('aria-controls'), container.querySelector('.expandableDescriptionViewport').id);
  for (let i = 0; i < 3; i++) {
    await act(async () => control.click());
    assert.equal(control.textContent, 'readLess');
    assert.equal(control.getAttribute('aria-expanded'), 'true');
    await act(async () => control.click());
    assert.equal(control.textContent, 'readMore');
    assert.equal(control.getAttribute('aria-expanded'), 'false');
    assert.equal(container.querySelector('.expandableDescriptionToggle'), control);
  }
});

test('an uninitiated Google callback never exchanges a code or follows its supplied state URL', async t => {
  const container = dom(t);
  window.history.replaceState(null, '', '/google-callback?code=untrusted&state=%2F%2Fevil.example');
  let exchanged = false;
  const load = modules({
    '~/i18n': i18n,
    'react-router': { Link: ({ to, children, ...props }) => React.createElement('a', { href: to, ...props }, children) },
    'next/navigation': { useRouter: () => ({}) },
    '~/API': { fetchFn: async () => { exchanged = true; throw new Error('unexpected exchange'); } },
    '~/components/loaders/loader': { default: () => null },
  });
  const Page = load('app/routes/googleCallback.tsx').default;
  const root = createRoot(container); container.mountedRoot = root;
  await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(Page))));
  assert.equal(exchanged, false);
  assert.match(container.textContent, /googleLoginRetry/);
  assert.equal(container.querySelector('a').getAttribute('href'), '/login?redirect=%2F');
});

test('vector discovery preserves parameters, authorization, cancellation and response pagination for all supported routes', async () => {
  for (const route of [
    'api/videos/search?q=Obrada%20%26%20zvuk&page=2&limit=10&sort=relevance',
    'api/videos/video-id/similar?page=2&limit=20',
    'api/videos/user/recommended?page=1&limit=20',
  ]) {
    const requests = [];
    const options = { headers: { Authorization: 'Bearer user' }, signal: new AbortController().signal };
    const vector = { videos: [{ id: 'semantic' }], pagination: { total: 21, page: 2, limit: 10, totalPages: 3 } };
    const regular = { videos: [{ id: 'keyword' }], pagination: { total: 1, page: 1, limit: 10, totalPages: 1 } };
    let vectorResult = vector;
    const { fetchVectorVideos } = modules({ '~/API': { fetchFn: async request => {
      requests.push(request);
      return request.route.includes('/vector') ? vectorResult : regular;
    } } })('app/videoDiscovery.ts');
    assert.equal(await fetchVectorVideos({ route, options }), vector);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].route, route.replace('?', '/vector?'));
    assert.equal(requests[0].options, options);
    requests.length = 0;
    vectorResult = { videos: [], pagination: { total: 0 } };
    assert.equal(await fetchVectorVideos({ route, options }), regular);
    assert.deepEqual(requests.map(request => request.route), [route.replace('?', '/vector?'), route]);
    assert.ok(requests.every(request => request.options === options));
  }
});

test('filter-only browsing stays on ordinary search; unpaginated similar discovery supports fallback', async () => {
  const requests = [];
  const { fetchVectorVideos } = modules({ '~/API': { fetchFn: async ({ route }) => {
    requests.push(route); return { videos: [] };
  } } })('app/videoDiscovery.ts');
  for (const query of ['category=category-id', 'tags=tag-id', 'person=person-id', 'q=']) {
    const route = `api/videos/search?${query}&page=1&limit=10`;
    await fetchVectorVideos({ route, options: {} });
    assert.equal(requests.pop(), route);
    assert.equal(requests.length, 0);
  }
  await fetchVectorVideos({ route: 'api/videos/video-id/similar', options: {} });
  assert.deepEqual(requests, ['api/videos/video-id/similar/vector', 'api/videos/video-id/similar']);
});

test('vector errors and aborted requests never trigger ordinary search', async () => {
  for (const error of [Object.assign(new Error('Unauthorized'), { status: 401 }), Object.assign(new Error('Forbidden'), { status: 403 }), new Error('Server unavailable')]) {
    let calls = 0;
    const { fetchVectorVideos } = modules({ '~/API': { fetchFn: async () => { calls++; throw error; } } })('app/videoDiscovery.ts');
    await assert.rejects(fetchVectorVideos({ route: 'api/videos/search?q=topic', options: {} }), actual => actual === error);
    assert.equal(calls, 1);
  }
  const controller = new AbortController();
  let calls = 0;
  const { fetchVectorVideos } = modules({ '~/API': { fetchFn: async () => { calls++; controller.abort(); return { videos: [] }; } } })('app/videoDiscovery.ts');
  await assert.rejects(fetchVectorVideos({ route: 'api/videos/search?q=topic', options: { signal: controller.signal } }), { name: 'AbortError' });
  assert.equal(calls, 1);
});

for (const surface of ['page', 'slider']) {
  for (const scenario of ['new-user', 'watched-all', 'vector-results', 'fallback-results', 'history-error', 'personalization-disabled']) {
    test(`${surface} recommendations: ${scenario}`, async t => {
      const container = dom(t);
      const requests = [];
      const load = modules({
        '~/i18n': i18n,
        '~/functions': { getToken: () => 'user' },
        'react-router': { useParams: () => ({ type: '1' }), Link: identity },
        'next/navigation': { useRouter: () => ({ replace: () => {} }) },
        '~/authorization/authorization': { useAuthorization: () => ({ can: () => true }) },
        '~/context': { CurrentNavContext: React.createContext({ setCurrentNav: () => {} }) },
        '~/constants': { ArrowSVG: null },
        '~/privacy/privacyPreferences': { usePrivacyPreferences: () => ({ preferences: { personalization: scenario !== 'personalization-disabled' }, openPreferences: () => {} }) },
        '~/components/customSelect/customSelect': { default: () => null },
        '../itemSlider/item': { default: ({ props }) => React.createElement('p', { 'data-video': props.id }, props.title) },
        './item': { default: ({ props }) => React.createElement('p', { 'data-video': props.id }, props.title) },
        './playlistItem': { default: () => null },
        '~/API': { fetchFn: async ({ route, options }) => {
          requests.push(route);
          assert.equal(new Headers(options.headers).get('Authorization'), 'Bearer user');
          assert.ok(options.signal instanceof AbortSignal);
          if (route.includes('/history')) {
            if (scenario === 'history-error') throw new Error('History unavailable');
            return { videos: scenario === 'watched-all' ? [{ id: 'watched' }] : [] };
          }
          const populated = scenario === 'vector-results' || (scenario === 'fallback-results' && !route.includes('/vector'));
          return { videos: populated ? [{ id: 'result', title: 'Recommended video' }] : [], pagination: { total: populated ? 1 : 0, totalPages: 1 } };
        } },
      });
      const Component = load(surface === 'page' ? 'app/components/videosPage/videosPage.tsx' : 'app/components/itemSlider/itemSlider.tsx').default;
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const root = createRoot(container); container.mountedRoot = root;
      t.after(() => client.clear());
      await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Component, { props: { type: 1, limit: 20 } }))));
      await waitForUpdates();
      if (scenario === 'personalization-disabled') {
        assert.deepEqual(requests, []);
        assert.doesNotMatch(container.textContent, /watchSomeVideos|noMoreRecommendations/);
        return;
      }
      assert.match(requests[0], /^api\/videos\/user\/recommended\/vector\?/);
      if (scenario === 'vector-results' || scenario === 'fallback-results') {
        assert.match(container.textContent, /Recommended video/);
        assert.equal(requests.length, scenario === 'vector-results' ? 1 : 2);
      } else {
        assert.equal(requests.length, 3);
        assert.equal(requests[1], requests[0].replace('/vector', ''));
        assert.equal(requests[2], 'api/videos/user/history?page=1&limit=1');
        if (scenario === 'history-error') {
          assert.match(container.querySelector('[role="alert"]').textContent, /searchLoadFailed/);
          assert.doesNotMatch(container.textContent, /watchSomeVideos|noMoreRecommendations/);
        } else {
          assert.match(container.textContent, new RegExp(scenario === 'watched-all' ? 'noMoreRecommendations' : 'watchSomeVideos'));
          assert.doesNotMatch(container.textContent, new RegExp(scenario === 'watched-all' ? 'watchSomeVideos' : 'noMoreRecommendations'));
        }
      }
    });
  }
}

function intersectionObserver(t) {
  const previous = globalThis.IntersectionObserver;
  const observers = new Set();
  globalThis.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; }
    observe() { observers.add(this); }
    disconnect() { observers.delete(this); }
  };
  t.after(() => { globalThis.IntersectionObserver = previous; });
  return async () => {
    await act(async () => {
      for (const observer of [...observers]) {
        // Browsers can report multiple intersections before React commits loading state.
        observer.callback([{ isIntersecting: true }]);
        observer.callback([{ isIntersecting: true }]);
      }
    });
    await waitForUpdates();
  };
}

test('infinite results respect both pagination formats, unknown totals, empty and repeated pages', () => {
  const { nextResultsPage, uniqueResults } = modules()('app/components/library/infiniteResults.ts');
  const getItems = response => response.videos;
  const first = { videos: [{ id: 'a' }, { id: 'b' }] };
  const second = { videos: [{ id: 'c' }, { id: 'd' }] };
  assert.equal(nextResultsPage(first, [first], 1, 2, getItems), 2);
  assert.equal(nextResultsPage({ ...second, videos: [{ id: 'c' }] }, [first, second], 2, 2, getItems), undefined);
  for (const pagination of [{ totalPages: 2 }, { total_pages: 2 }, { total: 4 }, { hasNextPage: false }]) {
    assert.equal(nextResultsPage({ ...second, pagination }, [first, second], 2, 2, getItems), undefined);
  }
  assert.equal(nextResultsPage({ ...first, pagination: { total: 4 } }, [first], 1, 2, getItems), 2);
  assert.equal(nextResultsPage({ ...first, pagination: { total: 8, limit: 2 } }, [first], 1, 20, getItems), 2);
  assert.equal(nextResultsPage(first, [first, first], 2, 2, getItems), undefined);
  assert.equal(nextResultsPage({ videos: [], pagination: { total: 100 } }, [first], 2, 2, getItems), undefined);
  assert.deepEqual(uniqueResults([...first.videos, { id: 'b' }, ...second.videos]).map(item => item.id), ['a', 'b', 'c', 'd']);
});

for (const type of ['1', '2']) {
  test(`${type === '1' ? 'recommended' : 'trending'} scroll appends results, retains them on failure, retries and stops at the end`, async t => {
    const container = dom(t);
    const scroll = intersectionObserver(t);
    const requests = [];
    let fail = true;
    const load = modules({
      '~/i18n': i18n,
      '~/functions': { getToken: () => 'user' },
      'react-router': { useParams: () => ({ type }) },
      'next/navigation': { useRouter: () => ({ replace: () => {} }) },
      '~/privacy/privacyPreferences': { usePrivacyPreferences: () => ({ preferences: { personalization: true }, openPreferences: () => {} }) },
      '../itemSlider/item': { default: ({ props }) => React.createElement('p', { 'data-video': props.id }, props.title) },
      '~/API': { fetchFn: async ({ route }) => {
        const url = new URL(route, 'https://api.example/');
        const page = Number(url.searchParams.get('page'));
        requests.push({ path: url.pathname, page });
        if (page === 2 && fail) throw new Error('Temporary failure');
        return { videos: page === 1 ? Array.from({ length: 20 }, (_, i) => ({ id: `v${i}`, title: `Video ${i}` })) : [{ id: 'v19', title: 'Duplicate' }, { id: 'v20', title: 'Last video' }], pagination: { totalPages: 2 } };
      } },
    });
    const Page = load('app/components/videosPage/videosPage.tsx').default;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const root = createRoot(container); container.mountedRoot = root;
    t.after(() => client.clear());
    await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page))));
    await waitForUpdates();
    assert.equal(container.querySelectorAll('[data-video]').length, 20);
    assert.doesNotMatch(container.textContent, /adminRowsPerPage/);
    await scroll();
    assert.equal(container.querySelectorAll('[data-video]').length, 20);
    assert.match(container.querySelector('[role="alert"]').textContent, /searchLoadFailed/);
    await scroll();
    assert.equal(requests.length, 2, 'failed pages must not automatically retry on every intersection');
    fail = false;
    await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'usersRetry').click());
    await waitForUpdates();
    assert.equal(container.querySelectorAll('[data-video]').length, 21);
    assert.equal(container.querySelectorAll('[data-video="v19"]').length, 1);
    assert.equal(container.querySelector('[role="alert"]'), null);
    assert.match(container.textContent, /Last video/);
    await scroll();
    assert.deepEqual(requests.map(request => request.page), [1, 2, 2]);
    assert.ok(requests.every(request => request.path === (type === '1' ? '/api/videos/user/recommended/vector' : '/api/videos/trending')));
  });
}

test('search scroll appends each content type independently and resets results for sort and query changes', async t => {
  const container = dom(t);
  const scroll = intersectionObserver(t);
  const requests = [];
  let searchValue = 'video';
  const load = modules({
    '~/i18n': i18n,
    '~/functions': { getToken: () => 'user' },
    'react-router': { useParams: () => ({ searchValue }), useSearchParams: () => [new URLSearchParams()], useNavigate: () => () => {}, Link: identity },
    './searchIcons': { SearchIcon: () => null },
    './searchResultCard': { default: ({ result }) => React.createElement('p', { 'data-result': `${result.kind}-${result.id}` }, result.title) },
    '~/components/customSelect/customSelect': { default: ({ onChange }) => React.createElement('button', { onClick: () => onChange('views') }, 'sort-views') },
    '~/API': { fetchFn: async ({ route }) => {
      const url = new URL(route, 'https://api.example/');
      const kind = url.pathname.includes('/videos/') ? 'videos' : url.pathname.includes('/playlists/') ? 'playlists' : 'people';
      const page = Number(url.searchParams.get('page'));
      const q = url.searchParams.get('q'); const sort = url.searchParams.get('sort') || 'relevance';
      requests.push({ kind, page, q, sort });
      return { [kind]: Array.from({ length: page === 1 ? 10 : 1 }, (_, i) => ({ id: `${q}-${sort}-${page}-${i}`, title: `${q} ${sort}`, name: `${q} ${sort}` })), pagination: { total: 11, limit: 10 } };
    } },
  });
  const Page = load('app/components/searchPage/searchPage.tsx').default;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRoot(container); container.mountedRoot = root;
  t.after(() => client.clear());
  const render = () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page)));
  await act(async () => render());
  await waitForUpdates();
  assert.equal(container.querySelectorAll('[data-result]').length, 10);
  assert.doesNotMatch(container.textContent, /adminRowsPerPage/);
  await scroll();
  assert.equal(container.querySelectorAll('[data-result]').length, 11);
  assert.deepEqual(requests.filter(request => request.page === 2).map(request => request.kind), ['videos']);
  for (const index of [1, 2]) {
    await act(async () => container.querySelectorAll('[aria-pressed]')[index].click());
    await waitForUpdates();
    assert.equal(container.querySelectorAll('[data-result]').length, 10);
    await scroll();
    assert.equal(container.querySelectorAll('[data-result]').length, 11);
  }
  await act(async () => container.querySelectorAll('[aria-pressed]')[0].click());
  assert.equal(container.querySelectorAll('[data-result]').length, 11);
  await act(async () => [...container.querySelectorAll('button')].find(button => button.textContent === 'sort-views').click());
  await waitForUpdates();
  assert.equal(container.querySelectorAll('[data-result]').length, 10);
  assert.ok([...container.querySelectorAll('[data-result]')].every(node => node.textContent === 'video views'));
  assert.ok(requests.filter(request => request.sort === 'views').every(request => request.page === 1));
  searchValue = 'new query';
  await act(async () => render());
  await waitForUpdates();
  assert.equal(container.querySelectorAll('[data-result]').length, 10);
  assert.ok([...container.querySelectorAll('[data-result]')].every(node => node.textContent === 'new query relevance'));
  assert.ok(requests.filter(request => request.q === 'new query').every(request => request.page === 1));
});

for (const scenario of ['invalid-id', 'not-found', 'deleted-cached-video', 'empty-response', 'server-error', 'valid-video']) {
  test(`video page handles ${scenario} without mounting controls for an unavailable video`, async t => {
    const container = dom(t);
    window.matchMedia = () => ({ matches: false });
    const videoId = scenario === 'invalid-id' ? 'f50c7ede-99cf-451d-ada6-d3d0e30a8191h' : 'f50c7ede-99cf-451d-ada6-d3d0e30a8191';
    const requests = [];
    const mounted = [];
    const control = name => ({ props }) => {
      React.useEffect(() => { mounted.push(name); }, []);
      return React.createElement('div', { 'data-control': name }, props?.title ?? name);
    };
    const load = modules({
      '~/i18n': i18n,
      '~/functions': { getToken: () => 'user' },
      'react-router': { useParams: () => ({ videoId }), useNavigate: () => () => {}, useLocation: () => ({ pathname: `/video/${videoId}`, search: '' }) },
      './playerCollection/playerCollection': { default: control('player') },
      './playerCollection/videoInfo': { default: control('info') },
      './playerCollection/similar': { default: control('similar') },
      './playerCollection/videoChapters': { default: control('chapters') },
      './playerCollection/playingPlaylist': { default: control('playlist') },
      './inPlaylist': { default: control('in-playlist') },
      './commentsSection': { default: control('comments') },
      '~/API': { fetchFn: async ({ route, options }) => {
        requests.push(route);
        assert.ok(options.signal instanceof AbortSignal);
        if (route.includes('/similar')) return { videos: [{ id: 'other' }] };
        if (scenario === 'not-found' || scenario === 'deleted-cached-video') throw Object.assign(new Error('Video not found'), { status: 404 });
        if (scenario === 'server-error') throw Object.assign(new Error('Unavailable'), { status: 503 });
        if (scenario === 'empty-response') return null;
        return { id: videoId, title: 'Playable video' };
      } },
    });
    const Page = load('app/components/playPage/playPage.tsx').default;
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    if (scenario === 'deleted-cached-video') client.setQueryData(['video', videoId], { id: videoId, title: 'Cached deleted video' });
    const root = createRoot(container); container.mountedRoot = root;
    t.after(() => client.clear());
    await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page))));
    await waitForUpdates();
    if (scenario === 'valid-video') {
      assert.ok(container.querySelector('[data-control="player"]'));
      assert.ok(container.querySelector('[data-control="comments"]'));
      assert.ok(requests.includes(`api/videos/${videoId}/similar/vector`));
      assert.ok(requests.includes(`api/videos/${videoId}/playback`));
    } else {
      assert.deepEqual(mounted, [], 'unavailable videos must never mount the player, comments or related panels');
      assert.equal(container.querySelector('.player-skeleton'), null);
      assert.equal(container.querySelector('[aria-busy="true"]'), null);
      assert.ok(requests.every(route => route === `api/videos/${videoId}`));
      if (scenario === 'server-error') {
        assert.match(container.textContent, /videoAnalyticsLoadFailed/);
        assert.doesNotMatch(container.textContent, /videoNotFound/);
        assert.ok([...container.querySelectorAll('button')].some(button => button.textContent === 'usersRetry'));
        assert.equal(requests.length, 3);
      } else {
        assert.equal(container.textContent, 'videoNotFound');
        assert.equal(requests.length, scenario === 'invalid-id' ? 0 : 1);
      }
    }
  });
}

test('theater transitions slide existing panels, reverse from current positions, preserve drafts and respect reduced motion and resizing', async t => {
  const container = dom(t);
  const videoId = 'f50c7ede-99cf-451d-ada6-d3d0e30a8191';
  let smallScreen = false;
  let reducedMotion = false;
  window.matchMedia = query => ({ matches: query.includes('1075px') ? smallScreen : query.includes('reduced-motion') ? reducedMotion : false });
  window.scrollTo = () => {};
  const animations = [];
  const timers = new Map();
  let timerId = 0;
  window.setTimeout = (callback, delay) => {
    assert.equal(delay, 500);
    timers.set(++timerId, callback);
    return timerId;
  };
  window.clearTimeout = id => timers.delete(id);
  HTMLElement.prototype.animate = function (frames, options) {
    const animation = { element: this, frames, options, progress: 0, cancelled: false, cancel() { this.cancelled = true; } };
    animations.push(animation);
    return animation;
  };
  HTMLElement.prototype.getBoundingClientRect = function () {
    const theater = this.closest('main')?.classList.contains('theater');
    let top = this.classList.contains('relevant') ? (theater ? 813 : 93) : (theater ? 813 : 563);
    let left = this.classList.contains('relevant') ? 840 : 20;
    const width = this.classList.contains('relevant') ? 400 : 800;
    const running = animations.find(animation => animation.element === this && !animation.cancelled);
    if (running) {
      const [, x, y] = running.frames[0].transform.match(/translate\(([-\d.]+)px, ([-\d.]+)px\)/);
      left += Number(x) * (1 - running.progress);
      top += Number(y) * (1 - running.progress);
    }
    return { top, left, width, height: 800, bottom: top + 800, right: left + width };
  };
  const mounts = new Map();
  const mounted = name => React.useEffect(() => { mounts.set(name, (mounts.get(name) ?? 0) + 1); }, []);
  const load = modules({
    '~/i18n': i18n,
    '~/functions': { getToken: () => 'token' },
    'react-router': { useParams: () => ({ videoId }), useLocation: () => ({ pathname: `/video/${videoId}`, search: '' }), useNavigate: () => () => {} },
    './playerCollection/playerCollection': { default: ({ props }) => {
      mounted('player'); return React.createElement('div', { className: `player ${props.class}` });
    } },
    './playerCollection/videoInfo': { default: ({ onOpenChapter }) => {
      mounted('details'); return React.createElement('button', { onClick: onOpenChapter }, 'open-chapters');
    } },
    './playerCollection/similar': { default: () => { mounted('similar'); return React.createElement('p', null, 'Similar Videos'); } },
    './playerCollection/videoChapters': { default: () => { mounted('chapters'); return React.createElement('input', { 'aria-label': 'note-draft', defaultValue: '' }); } },
    './inPlaylist': { default: () => null },
    './commentsSection': { default: () => { mounted('comments'); return React.createElement('textarea', { 'aria-label': 'comment-draft', defaultValue: '' }); } },
    '~/API': { fetchFn: async ({ route }) => route.includes('/similar') ? { videos: [{ id: 'other' }] } : { id: videoId, title: 'Video' } },
  });
  const Page = load('app/components/playPage/playPage.tsx').default;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  t.after(() => client.clear());
  const root = createRoot(container); container.mountedRoot = root;
  await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Page))));
  await waitForUpdates();
  await act(async () => container.querySelector('button').click());
  const page = container.querySelector('main');
  const details = container.querySelector('.watchDetails');
  const sidebar = container.querySelector('.relevant');
  const player = container.querySelector('.player');
  const comment = container.querySelector('textarea');
  const note = container.querySelector('input');
  comment.value = 'Unsubmitted comment';
  note.value = 'Unsaved note';
  const toggle = () => act(async () => window.dispatchEvent(new CustomEvent('theater-mode')));
  await toggle();
  assert.equal(page.classList.contains('theater'), true);
  assert.equal(page.classList.contains('is-theater-transitioning'), true);
  assert.equal(animations.length, 2);
  const slide = animations.find(animation => animation.element === sidebar);
  assert.equal(slide.frames[0].transform, 'translate(0px, -720px)');
  assert.equal(slide.options.duration, 420);
  animations.forEach(animation => { animation.progress = 0.5; });
  await toggle();
  assert.equal(page.classList.contains('theater'), false);
  assert.ok(animations.slice(0, 2).every(animation => animation.cancelled));
  assert.equal(animations[3].frames[0].transform, 'translate(0px, 360px)', 'Rapid reversal starts from the current visible position');
  assert.equal(container.querySelector('.player'), player);
  assert.equal(container.querySelector('.watchDetails'), details);
  assert.equal(container.querySelector('.relevant'), sidebar);
  assert.equal(container.querySelector('textarea'), comment);
  assert.equal(container.querySelector('input'), note);
  assert.equal(comment.value, 'Unsubmitted comment');
  assert.equal(note.value, 'Unsaved note');
  assert.ok([...mounts.values()].every(count => count === 1), 'Theater switching must not remount the video or panels');
  await act(async () => [...timers.values()][0]());
  assert.equal(page.classList.contains('is-theater-transitioning'), false);
  assert.ok(animations.every(animation => animation.cancelled));
  reducedMotion = true;
  await toggle();
  assert.equal(page.classList.contains('theater'), true);
  assert.equal(page.classList.contains('is-theater-transitioning'), false);
  assert.equal(animations.length, 4);
  reducedMotion = false;
  await toggle();
  assert.equal(page.classList.contains('is-theater-transitioning'), true);
  smallScreen = true;
  await act(async () => window.dispatchEvent(new Event('resize')));
  assert.equal(page.classList.contains('theater'), false);
  assert.equal(page.classList.contains('is-theater-transitioning'), false);
  assert.ok(animations.every(animation => animation.cancelled));
  assert.equal(timers.size, 0);
  await toggle();
  assert.equal(page.classList.contains('theater'), false, 'Mobile theater remains disabled');
  smallScreen = false;
  await act(async () => window.dispatchEvent(new Event('resize')));
  await act(async () => {
    window.dispatchEvent(new CustomEvent('theater-mode'));
    window.dispatchEvent(new CustomEvent('theater-mode'));
  });
  assert.equal(page.classList.contains('theater'), false);
  await act(async () => [...timers.values()][0]());
  assert.equal(page.classList.contains('is-theater-transitioning'), false, 'Two toggles in one render must not leave transition styles stuck');
});

test('a player mounted after video loading survives pending layout measurements and anchor replacement', async t => {
  const container = dom(t);
  const video = { id: '8fc293a2-15a8-466d-b8e5-6c21ad64e133', title: 'Existing video', people: [], percentage_watched: 0, progress_seconds: 0 };
  let pathname = `/video/${video.id}`;
  let measured = false;
  let loaded = false;
  let anchorKey = 0;
  const resizeCallbacks = new Set();
  const originals = new Map(['ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame'].map(key => [key, globalThis[key]]));
  globalThis.ResizeObserver = class {
    constructor(callback) { this.callback = callback; }
    observe() { resizeCallbacks.add(this.callback); }
    disconnect() { resizeCallbacks.delete(this.callback); }
  };
  globalThis.requestAnimationFrame = callback => setTimeout(callback, 0);
  globalThis.cancelAnimationFrame = clearTimeout;
  t.after(() => { for (const [key, value] of originals) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  window.matchMedia = () => ({ matches: false });
  HTMLElement.prototype.getBoundingClientRect = function () {
    return { top: 100, left: 50, width: measured ? 800 : 0, height: measured ? 450 : 0 };
  };
  const load = modules({
    '~/i18n': i18n,
    'next/navigation': { usePathname: () => pathname, useRouter: () => ({ push: () => {} }) },
    '~/components/playPage/playerCollection/muxPlayer': { default: ({ videoId }) => React.createElement('div', { 'data-media': videoId }) },
    './useFloatingMiniPlayer': { useFloatingMiniPlayer: () => ({ miniPlayerRef: React.useRef(null), safeAreaRef: React.useRef(null), isPositionReady: true }) },
    './usePlayerMorphTransition': { usePlayerMorphTransition: () => false },
  });
  const Provider = load('app/components/persistentVideo/persistentVideoProvider.tsx').default;
  const Player = load('app/components/playPage/playerCollection/playerCollection.tsx').default;
  const root = createRoot(container); container.mountedRoot = root;
  const render = () => root.render(React.createElement(Provider, null, loaded ? React.createElement(Player, { key: anchorKey, props: video }) : React.createElement('p', null, 'Loading video')));
  await act(async () => render());
  assert.equal(container.querySelector('[data-media]'), null);
  await act(async () => { loaded = true; render(); });
  await waitForUpdates();
  assert.ok(container.querySelector('[data-media]'), 'the playback session must survive until the anchor can be measured');
  assert.equal(container.querySelector('aside').getAttribute('aria-hidden'), 'true');
  await act(async () => { measured = true; for (const callback of resizeCallbacks) callback(); });
  await waitForUpdates();
  assert.equal(container.querySelector('aside').getAttribute('aria-hidden'), 'false');
  assert.equal(container.querySelector('aside').style.width, '800px');
  await act(async () => { measured = false; anchorKey++; render(); });
  await waitForUpdates();
  assert.ok(container.querySelector('[data-media]'), 'replacing a player anchor on the same video must not close the session');
  await act(async () => { measured = true; for (const callback of resizeCallbacks) callback(); });
  await waitForUpdates();
  assert.equal(container.querySelector('aside').getAttribute('aria-hidden'), 'false');
  await act(async () => { pathname = '/'; loaded = false; render(); });
  await waitForUpdates();
  assert.equal(container.querySelector('[data-media]'), null, 'leaving a paused video still clears the session');
});

test('video notes validate timestamps, normalize API data and share CRUD updates without crossing videos', async t => {
  const container = dom(t);
  const grants = new Set(['notes.read_own', 'notes.create', 'notes.edit_own', 'notes.delete_own']);
  let serverNotes = [{ id: 'n1', video_id: 'video-a', title: 'First', text: 'Remember', timestamp: '42.5', color: 'blue' }];
  const requests = [];
  const load = modules({
    '~/authorization/authorization': { useAuthorization: () => ({ can: key => grants.has(key), loading: false }) },
    '~/API': { fetchFn: async request => {
      requests.push(request);
      const method = request.options.method ?? 'GET';
      if (method === 'GET') return { success: true, notes: request.route.endsWith('video-a') ? serverNotes : [] };
      const input = request.options.body ? JSON.parse(request.options.body) : undefined;
      if (method === 'POST') { const note = { ...input, id: 'n2' }; serverNotes.push(note); return { success: true, note }; }
      if (method === 'PATCH') { const note = { ...serverNotes.find(n => n.id === 'n2'), ...input }; serverNotes = serverNotes.map(n => n.id === 'n2' ? note : n); return { success: true, note }; }
      serverNotes = serverNotes.filter(n => n.id !== 'n2'); return { success: true, deleted: true };
    } },
  });
  const auth = load('app/auth/session.ts'); auth.saveSession(session('notes-user'), false);
  const { useVideoNotes, parseNoteTime, noteColor } = load('app/components/playPage/notes/videoNotes.ts');
  assert.equal(parseNoteTime('1:02:03.5'), 3723.5);
  assert.equal(parseNoteTime('0:00'), 0);
  for (const invalid of ['-1', '1:60', 'Infinity', 'abc', '1:2:3:4', '']) assert.equal(parseNoteTime(invalid), null);
  assert.equal(noteColor('url(unsafe)'), 'var(--accentBlue3)');
  const hooks = {};
  function Probe({ name, video }) { hooks[name] = useVideoNotes(video); return React.createElement('p', { 'data-probe': name }, JSON.stringify(hooks[name].notes)); }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  t.after(() => client.clear());
  const root = createRoot(container); container.mountedRoot = root;
  await act(async () => root.render(React.createElement(QueryClientProvider, { client },
    React.createElement(Probe, { name: 'panel', video: 'video-a' }), React.createElement(Probe, { name: 'markers', video: 'video-a' }), React.createElement(Probe, { name: 'other', video: 'video-b' }))));
  await waitForUpdates();
  assert.equal(hooks.panel.notes[0].timestamp, 42.5);
  assert.equal(requests.filter(r => r.route.endsWith('video-a')).length, 1, 'panel and markers share a single query');
  const input = { title: '<b>A note</b>', text: 'Body', timestamp: 0, color: 'green' };
  await act(async () => hooks.panel.mutation.mutateAsync({ type: 'create', input })); await waitForUpdates();
  assert.equal(hooks.markers.notes[0].id, 'n2'); assert.equal(hooks.other.notes.length, 0);
  assert.equal(JSON.parse(requests.find(r => r.options.method === 'POST').options.body).video_id, 'video-a');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer notes-user');
  await act(async () => hooks.panel.mutation.mutateAsync({ type: 'edit', id: 'n2', input: { ...input, timestamp: 60 } })); await waitForUpdates();
  assert.equal(hooks.markers.notes[1].timestamp, 60);
  grants.delete('notes.delete_own');
  await act(async () => { await assert.rejects(hooks.panel.mutation.mutateAsync({ type: 'delete', id: 'n2' }), /Not authorized/); });
  assert.equal(requests.filter(r => r.options.method === 'DELETE').length, 0);
  grants.add('notes.delete_own');
  await act(async () => hooks.panel.mutation.mutateAsync({ type: 'delete', id: 'n2' })); await waitForUpdates();
  assert.equal(hooks.markers.notes.length, 1);
  await act(async () => auth.clearSession()); await waitForUpdates();
  assert.equal(hooks.panel.notes.length, 0, 'signing out immediately hides private notes');
});

test('notes editor keeps a failed draft, seeks from timestamps and cancels deletion without a request', async t => {
  const container = dom(t);
  // React was loaded before the DOM; its legacy input fallback needs these in jsdom.
  window.HTMLElement.prototype.attachEvent = () => {};
  window.HTMLElement.prototype.detachEvent = () => {};
  const note = { id: 'n1', video_id: 'video-a', title: '<img src=x>', text: 'Original body', timestamp: 12, color: 'purple' };
  const writes = [];
  const load = modules({
    '~/i18n': i18n,
    '~/constants': { BookmarkSVG: null, EditSVG: null, DeleteSVG: null },
    'react-router': { Link: ({ to, children }) => React.createElement('a', { href: to }, children) },
    '~/authorization/authorization': { useAuthorization: () => ({ can: () => true, loading: false }) },
    '~/API': { fetchFn: async request => {
      if (!request.options.method) return { success: true, notes: [note] };
      writes.push(request); throw new Error('Network unavailable');
    } },
  });
  load('app/auth/session.ts').saveSession(session('notes-user'), false);
  const NotesPanel = load('app/components/playPage/notes/notesPanel.tsx').default;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); t.after(() => client.clear());
  const root = createRoot(container); container.mountedRoot = root;
  await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(NotesPanel, { videoId: 'video-a', duration: 120 })))); await waitForUpdates();
  assert.equal(container.querySelector('article h3').textContent, note.title); assert.equal(container.querySelector('img'), null);
  let seek; window.addEventListener('player:seek', e => seek = e.detail, { once: true });
  await act(async () => container.querySelector('article button').click()); assert.deepEqual(seek, { videoId: 'video-a', seconds: 12 });
  await act(async () => container.querySelector('[aria-label="notesDelete"]').click());
  const cancel = [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent === 'cancel');
  await act(async () => cancel.click()); assert.equal(writes.length, 0);
  await act(async () => container.querySelector('[aria-label="notesEdit"]').click());
  assert.equal(container.querySelector('input[aria-label="title"]').value, note.title);
  await act(async () => container.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  await waitForUpdates();
  assert.equal(writes[0].options.method, 'PATCH');
  assert.equal(container.querySelector('input[aria-label="title"]').value, note.title);
  assert.equal(container.querySelector('textarea').value, note.text);
  assert.match(container.querySelector('[role="alert"]').textContent, /notesSaveError/);
  assert.equal(container.querySelector('button[type="submit"]').disabled, false);
});

test('note markers position against the actual seek track and open scoped editing', async t => {
  const container = dom(t);
  const previousResize = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  t.after(() => { if (previousResize) globalThis.ResizeObserver = previousResize; else delete globalThis.ResizeObserver; });
  const controller = document.createElement('div'); document.body.append(controller);
  const range = document.createElement('media-time-range'); const shadow = range.attachShadow({ mode: 'open' });
  const track = document.createElement('div'); track.id = 'track'; shadow.append(track); controller.append(range);
  // Simulate controls halfway through their scale animation.
  range.getBoundingClientRect = () => ({ left: 20, top: 440, width: 420, height: 12 });
  Object.defineProperties(range, { offsetWidth: { value: 840 }, offsetHeight: { value: 24 } });
  track.getBoundingClientRect = () => ({ left: 30, top: 450, width: 400 });
  let paused = false;
  const player = Object.assign(new window.EventTarget(), { mediaController: controller, duration: 120, currentTime: 0, pause: () => { paused = true; } });
  const note = { id: 'n1', video_id: 'v1', title: 'At halfway', text: 'A private note', timestamp: 60, color: 'green' };
  const load = modules({
    '~/i18n': i18n,
    '~/constants': { BookmarkSVG: null, EditSVG: null, DeleteSVG: null, CloseSVG: null },
    '~/authorization/authorization': { useAuthorization: () => ({ can: () => true, loading: false }) },
    '~/API': { fetchFn: async () => ({ success: true, notes: [note] }) },
  });
  load('app/auth/session.ts').saveSession(session('notes-user'), false);
  const NoteMarkers = load('app/components/playPage/notes/noteMarkers.tsx').default;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); t.after(() => client.clear());
  const root = createRoot(container); container.mountedRoot = root;
  const render = compact => act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(NoteMarkers, { player, videoId: 'v1', compact }))));
  await render(false); await waitForUpdates();
  const marker = controller.querySelector('.video-note-marker');
  assert.equal(marker.style.left, '50%'); assert.equal(controller.querySelector('.video-note-markers').style.left, '20px');
  await act(async () => marker.click());
  assert.equal(controller.querySelector('.video-note-popup h3').textContent, note.title);
  let request; window.addEventListener('player:open-notes', event => request = event.detail, { once: true });
  await act(async () => controller.querySelector('[aria-label="notesEdit"]').click());
  assert.equal(paused, true); assert.deepEqual(request, { videoId: 'v1', noteId: 'n1', action: 'edit' });
  await render(true);
  assert.equal(controller.querySelector('.video-note-markers'), null, 'mini player does not retain crowded interactive markers');
});

for (const firstResponse of ['details', 'videos']) {
  test(`playlist read more measures the mounted description when ${firstResponse} arrive first`, async t => {
    const container = dom(t);
    let detailsLoading = true;
    let videosLoading = true;
    let scrollHeight = 160;
    const playlist = { id: 'p1', title: 'Playlist', description: 'A long description', video_count: 0 };
    Object.defineProperty(window.HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 40 });
    Object.defineProperty(window.HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => scrollHeight });
    let fontsReady;
    const fonts = new window.EventTarget();
    fonts.ready = new Promise(resolve => { fontsReady = resolve; });
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
    const load = modules({
      '~/i18n': i18n,
      '~/env': { env: { siteUrl: 'https://example.invalid', apiBaseUrl: 'https://api.example.invalid' } },
      '~/authorization/authorization': { useAuthorization: () => ({ can: () => false }) },
      '~/constants': { BookmarkSVG: null, PlaySVG: null, ShareSVG: null },
      '~/functions': { getToken: () => '', formatDescription: value => value },
      '~/API': { fetchFn: async () => ({}) },
      'react-router': { useParams: () => ({ id: 'p1' }), useNavigate: () => () => {} },
      '../itemSlider/item': { default: () => null },
      '@tanstack/react-query': { useQuery: ({ queryKey }) => queryKey[0].startsWith('playlist-videos')
        ? { isLoading: videosLoading, data: videosLoading ? undefined : { videos: [] } }
        : { isLoading: detailsLoading, data: detailsLoading ? undefined : { playlist } } },
    });
    const PlaylistPage = load('app/components/playlistPage/playlistPage.tsx').default;
    const root = createRoot(container); container.mountedRoot = root;
    const render = () => act(async () => root.render(React.createElement(PlaylistPage)));
    const toggle = () => container.querySelector('.expandableDescriptionToggle');
    await render();
    if (firstResponse === 'details') detailsLoading = false; else videosLoading = false;
    await render();
    assert.equal(container.querySelector('.expandableDescriptionViewport'), null, 'still showing the loading header');
    detailsLoading = false; videosLoading = false;
    await render();
    assert.ok(toggle(), 'long description needs read more without a resize or navigation');
    await act(async () => toggle().click());
    assert.equal(toggle().getAttribute('aria-expanded'), 'true');
    assert.equal(container.querySelector('.expandableDescription').dataset.open, 'true');
    await act(async () => toggle().click());
    assert.equal(toggle().getAttribute('aria-expanded'), 'false');

    // The visible two-line box can stay the same height while font metrics
    // change its scrollHeight, so ResizeObserver alone is insufficient.
    scrollHeight = 40;
    await act(async () => window.dispatchEvent(new Event('resize')));
    assert.equal(toggle(), null);
    scrollHeight = 160;
    await act(async () => fontsReady());
    assert.ok(toggle(), 'remeasure after the initial font load');
    scrollHeight = 40;
    await act(async () => fonts.dispatchEvent(new Event('loadingdone')));
    assert.equal(toggle(), null, 'short descriptions do not retain a toggle');
    scrollHeight = 160;
    await act(async () => fonts.dispatchEvent(new Event('loadingdone')));
    assert.ok(toggle(), 'later font loads also remeasure');

    videosLoading = true; await render();
    videosLoading = false; await render();
    assert.ok(toggle(), 'reattach measurement when identical content remounts');
  });
}


test('channel dropdowns independently sort videos and playlists with all four orders', async t => {
  const container = dom(t);
  const previousResizeObserver = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  t.after(() => { globalThis.ResizeObserver = previousResizeObserver; });
  const requests = [];
  let pathname = '/channel/channel';
  const routeListeners = new Set();
  const subscribe = listener => { routeListeners.add(listener); return () => routeListeners.delete(listener); };
  const load = modules({
    '~/i18n': i18n,
    '~/env': { env: { siteUrl: 'https://app.example' } },
    '~/functions': { getToken: () => 'token', formatDescription: value => value },
    '~/constants': {},
    'react-router': { useParams: () => ({ id: 'channel' }), useLocation: () => ({ pathname: React.useSyncExternalStore(subscribe, () => pathname) }), useNavigate: () => route => { pathname = route; routeListeners.forEach(listener => listener()); }, Link: ({ children, to, ...props }) => React.createElement('a', { ...props, href: to }, children) },
    '../itemSlider/item': { default: () => null },
    '../itemSlider/playlistItem': { default: () => null },
    '~/API': { fetchFn: async ({ route }) => {
      requests.push(route);
      if (route.includes('/videos?')) return { videos: [{ id: 'video' }] };
      if (route.includes('/playlists?')) return { playlists: [{ id: 'playlist' }] };
      return { channel: { id: 'channel', name: 'Channel', description: '' } };
    } },
  });
  const ChannelPage = load('app/components/channelPage/channelPage.tsx').default;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  t.after(() => client.clear());
  const root = createRoot(container); container.mountedRoot = root;
  await act(async () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(ChannelPage))));
  await waitForUpdates();
  const select = container.querySelector('.channelSortSelect');
  assert.equal(container.querySelectorAll('.channelSortSelect').length, 1);
  for (const kind of ['videos', 'playlists']) {
    const tab = container.querySelector(`[role="tab"][id$="-${kind}-tab"]`);
    await act(async () => tab.click());
    const panel = container.querySelector(`[role="tabpanel"][id$="-${kind}-panel"]`);
    assert.equal(panel.hidden, false);
    assert.equal(container.querySelectorAll('[role="tabpanel"]:not([hidden])').length, 1);
    for (const [label, by, order] of [
      ['channelSortMostPopular', 'view_count', 'desc'], ['channelSortLeastPopular', 'view_count', 'asc'],
      ['channelSortOldest', 'created_at', 'asc'], ['channelSortNewest', 'created_at', 'desc'],
    ]) {
      await act(async () => select.querySelector('.customSelectTrigger').click());
      const option = [...select.querySelectorAll('[role="option"]')].find(node => node.textContent === label);
      await act(async () => option.click()); await waitForUpdates();
      assert.equal(select.querySelector('.customSelectValue').textContent, label);
      assert.ok(requests.some(route => route.includes(`/${kind}?sortBy=${by}&sortOrder=${order}`)));

    }
  }
});

for (const remember of [false, true]) {
  test(`Google callback stays on the loader across session remounts (remember=${remember})`, async t => {
    const container = dom(t);
    const realWindow = window;
    const navigations = [];
    let search = '';
    globalThis.window = new Proxy(realWindow, {
      get(target, key) {
        if (key === 'location') return { search, replace: url => navigations.push(url) };
        const value = Reflect.get(target, key, target);
        return ['addEventListener', 'removeEventListener', 'dispatchEvent'].includes(key) ? value.bind(target) : value;
      },
    });
    let respond;
    let exchanges = 0;
    const load = modules({
      '~/i18n': i18n,
      'react-router': { Link: ({ to, children }) => React.createElement('a', { href: to }, children) },
      'next/navigation': { useRouter: () => ({}) },
      '~/API': { fetchFn: () => { exchanges++; return new Promise(resolve => { respond = resolve; }); } },
    });
    const oauth = load('app/auth/googleOAuth.ts');
    const auth = load('app/auth/session.ts');
    const state = oauth.startGoogleAttempt('/video/example?t=42', remember);
    search = `?code=google-code&state=${state}`;
    const Boundary = load('app/auth/sessionBoundary.tsx').default;
    const Callback = load('app/routes/googleCallback.tsx').default;
    const root = createRoot(container); container.mountedRoot = root;
    let version = 0;
    const render = () => act(async () => root.render(React.createElement(Boundary, null, React.createElement(React.StrictMode, null, React.createElement(Callback, { key: version })))));
    await render();
    assert.equal(exchanges, 1);
    assert.ok(container.querySelector('.loader'));
    version++;
    await render();
    assert.equal(exchanges, 1, 'a pending remount must reuse the exchange');
    assert.ok(!container.querySelector('[role="alert"]'));
    await act(async () => respond({ success: true, ...session('google-user') }));
    await waitForUpdates();
    assert.ok(!container.querySelector('[role="alert"]'), 'successful login must not flash the retry error after saveSession remounts the callback');
    assert.ok(container.querySelector('.loader'), 'keep the loader until the browser finishes navigation');
    assert.equal(auth.getToken(), 'google-user');
    assert.equal(!!localStorage.getItem('user'), remember);
    assert.equal(!!sessionStorage.getItem('user'), !remember);
    version++;
    await render();
    assert.ok(!container.querySelector('[role="alert"]'));
    assert.equal(exchanges, 1, 'never exchange the single-use code twice');
    assert.deepEqual(navigations, ['/video/example?t=42']);
    await act(async () => root.unmount());
    container.mountedRoot = null;
    globalThis.window = realWindow;
    await waitForUpdates();
  });
}

test('Google exchange failure still offers retry without storing a session', async t => {
  const container = dom(t);
  let exchanges = 0;
  const load = modules({
    '~/i18n': i18n,
    'react-router': { Link: ({ to, children }) => React.createElement('a', { href: to }, children) },
    '~/API': { fetchFn: async () => { exchanges++; throw new Error('Network failure'); } },
  });
  const oauth = load('app/auth/googleOAuth.ts');
  const state = oauth.startGoogleAttempt('/playlist/example', false);
  window.history.replaceState({}, '', `/google-callback?code=failed-code&state=${state}`);
  const Callback = load('app/routes/googleCallback.tsx').default;
  const root = createRoot(container); container.mountedRoot = root;
  await act(async () => root.render(React.createElement(React.StrictMode, null, React.createElement(Callback))));
  assert.equal(exchanges, 1);
  assert.ok(container.querySelector('[role="alert"]'));
  assert.equal(container.querySelector('a').getAttribute('href'), '/login?redirect=%2Fplaylist%2Fexample');
  assert.equal(load('app/auth/session.ts').getToken(), null);
});

test('mobile player settings keeps native menus in a modal and restores desktop controls and scrolling', t => {
  dom(t);
  const mediaListeners = new Set();
  const media = { matches: true, addEventListener: (_, fn) => mediaListeners.add(fn), removeEventListener: (_, fn) => mediaListeners.delete(fn) };
  let reducedMotion = true;
  window.matchMedia = query => query.includes("prefers-reduced-motion") ? { matches: reducedMotion } : media;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
  const player = document.createElement('div');
  document.body.append(player);
  const playerRoot = player.attachShadow({ mode: 'open' });
  // Query uses the actual Mux theme tag; a minimal shadow host is sufficient here.
  const themeHost = document.createElement('media-theme');
  playerRoot.append(themeHost);
  const themeRoot = themeHost.attachShadow({ mode: 'open' });
  themeRoot.innerHTML = '<media-controller><media-settings-menu anchor="auto" hidden><media-playback-rate-menu slot="submenu" hidden></media-playback-rate-menu></media-settings-menu><media-settings-menu-button tabindex="0"></media-settings-menu-button></media-controller>';
  const menu = themeRoot.querySelector('media-settings-menu');
  const button = themeRoot.querySelector('media-settings-menu-button');
  const { setupMobilePlayerSettings } = modules()('app/components/playPage/playerCollection/mobilePlayerSettings.ts');
  document.documentElement.style.overflow = 'auto';
  const cleanup = setupMobilePlayerSettings(player, { settings: 'Podešavanja', close: 'Zatvori' });
  const dialog = themeRoot.querySelector('dialog');
  assert.equal(dialog.querySelector(".sheet-close").getAttribute("aria-label"), "Zatvori");
  assert.ok(dialog.querySelector(".sheet-close svg"));
  button.click();
  assert.equal(dialog.open, true);
  assert.equal(menu.parentElement, dialog);
  assert.equal(menu.hidden, false);
  assert.equal(menu.hasAttribute('anchor'), false);
  assert.equal(dialog.getAttribute('aria-label'), 'Podešavanja');
  assert.equal(document.documentElement.style.overflow, 'hidden');
  dialog.querySelector('button').click();
  assert.equal(dialog.open, false);
  assert.equal(menu.parentElement.tagName, 'MEDIA-CONTROLLER');
  assert.equal(menu.getAttribute('anchor'), 'auto');
  assert.equal(document.documentElement.style.overflow, 'auto');
  button.click();
  dialog.dispatchEvent(new Event('close')); // Stale native event after a rapid reopen.
  assert.equal(dialog.open, true);
  assert.equal(menu.parentElement, dialog);
  dialog.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(dialog.open, false);
  const invoke = new Event('invoke');
  invoke.relatedTarget = button;
  menu.dispatchEvent(invoke); // Keyboard activation from Media Chrome.
  assert.equal(dialog.open, true);
  media.matches = false;
  mediaListeners.forEach(fn => fn());
  assert.equal(dialog.open, false);
  let desktopClicks = 0;
  button.addEventListener('click', () => desktopClicks++);
  button.click();
  assert.equal(desktopClicks, 1);
  assert.equal(dialog.open, false);
  media.matches = true;
  reducedMotion = false;
  button.click();
  dialog.querySelector('.sheet-close').click();
  assert.equal(dialog.open, true, 'Keep the dialog mounted throughout the exit animation');
  assert.equal(dialog.hasAttribute('data-closing'), true);
  assert.equal(document.documentElement.style.overflow, 'hidden');
  const transitionEnd = new Event('transitionend');
  transitionEnd.propertyName = 'transform';
  dialog.dispatchEvent(transitionEnd);
  assert.equal(dialog.open, false);
  assert.equal(document.documentElement.style.overflow, 'auto');
  button.click();
  dialog.getBoundingClientRect = () => ({ height: 400 });
  const header = dialog.querySelector('.sheet-header');
  const touch = (type, y, time, target = header) => {
    const event = new Event(type, { bubbles: true, composed: true, cancelable: true });
    const point = { identifier: 1, clientX: 40, clientY: y };
    event.touches = type === 'touchend' || type === 'touchcancel' ? [] : [point];
    event.changedTouches = [point];
    Object.defineProperty(event, 'timeStamp', { value: time });
    target.dispatchEvent(event);
  };
  touch('touchstart', 100, 0);
  touch('touchmove', 125, 200);
  assert.equal(dialog.style.getPropertyValue('--sheet-drag-y'), '25px');
  touch('touchend', 125, 210);
  assert.equal(dialog.open, true, 'Short, slow drags snap back');
  assert.equal(dialog.style.getPropertyValue('--sheet-drag-y'), '');
  menu.style.overflowY = 'auto';
  Object.defineProperty(menu, 'scrollHeight', { value: 800 });
  Object.defineProperty(menu, 'clientHeight', { value: 200 });
  menu.scrollTop = 80;
  touch('touchstart', 100, 300, menu);
  touch('touchmove', 240, 500, menu);
  touch('touchend', 240, 510, menu);
  assert.equal(dialog.hasAttribute('data-closing'), false, 'Scrollable lists retain their gesture');
  touch('touchstart', 100, 600);
  touch('touchmove', 250, 800);
  touch('touchcancel', 250, 810);
  assert.equal(dialog.hasAttribute('data-closing'), false, 'Cancelled gestures must not dismiss');
  touch('touchstart', 100, 900);
  touch('touchmove', 250, 1100);
  touch('touchend', 250, 1110);
  assert.equal(dialog.hasAttribute('data-closing'), true, 'A downward swipe dismisses smoothly');
  dialog.dispatchEvent(transitionEnd);
  assert.equal(dialog.open, false);
  button.click();
  cleanup();
  assert.equal(document.documentElement.style.overflow, 'auto');
  assert.equal(themeRoot.querySelector('dialog'), null);
  assert.equal(themeRoot.querySelector('style'), null);
  assert.equal(menu.parentElement.tagName, 'MEDIA-CONTROLLER');
  assert.equal(mediaListeners.size, 0);
});

for (const kind of ['video', 'playlist', 'post']) {
  test(`${kind} row options open independently of visibility and close by cancel, backdrop, Escape and drag`, async t => {
    const container = dom(t);
    window.matchMedia = query => ({ matches: query === '(max-width: 768px)', addEventListener() {}, removeEventListener() {} });
    document.body.style.overflow = 'scroll';
    const load = modules({
      '~/i18n': { useI18n: () => ({ t: key => key, locale: 'en' }) },
      '~/authorization/authorization': { useAuthorization: () => ({ canAny: () => true, can: () => true, user: { id: 'author' } }) },
      '~/constants': {},
      '~/functions': { getToken: () => '', formatDate: () => 'Date', formatDescription: value => value, formatDuration: () => '1:00', formatViews: () => '0' },
      '~/components/shared/videoMedia': { getVideoThumbnail: () => '/thumbnail.webp' },
      '~/components/confirmPopup/confirmDialog': { ConfirmDialog: () => null },
      '~/components/confirmPopup/useConfirm': { useConfirm: () => ({ confirm: async () => false, dialogProps: {} }) },
      '@tanstack/react-query': { useQueryClient: () => ({}), useInfiniteQuery: () => ({}) },
      './usePosts': { usePosts: () => ({ posts: [{ id: 'one', title: 'Item one', text: 'Long post content', status: 'private', createdAt: '2026-09-30', blockTypes: ['text'] }], pagination: { total: 1, totalPages: 1 }, refresh: async () => {}, loading: false }) },
      '../myVideosPage/sidebar/sidebar': { default: () => null },
      '../library/pagination': { default: () => null },
      '../library/statusPicker': { default: () => null },
      '../confirmPopup/confirmDialog': { ConfirmDialog: () => null },
      '../confirmPopup/useConfirm': { useConfirm: () => ({ confirm: async () => false, dialogProps: {} }) },
      './PostEditor': { default: () => null },
      './PostDialog': { default: () => null },
      './PostCard': { default: () => null },
      'react-router': { Link: ({ to, children, ...rest }) => React.createElement('a', { href: to, ...rest }, children) },
    });
    const Row = load(kind === 'video' ? 'app/components/myVideosPage/videoRow/videoRow.tsx' : kind === 'playlist' ? 'app/components/myPlaylists/playlistRow/playlistRow.tsx' : 'app/components/posts/MyPostsPage.tsx').default;
    const root = createRoot(container); container.mountedRoot = root;
    const row = id => kind === 'video'
      ? React.createElement(Row, {
          key: id,
          video: { id, title: `Item ${id}`, visibility: 'private' },
          isSelected: false,
          onToggleSelect() {},
        })
      : React.createElement(Row, {
          key: id,
          props: { id, title: `Item ${id}`, visibility: 'private', status: 'private' },
          isSelected: false,
          setSelectedPlaylists() {},
        });
    await act(async () => root.render(kind === 'post' ? React.createElement(Row) : React.createElement('table', null, React.createElement('tbody', null, row('one'), row('two')))));
    assert.equal(document.body.style.overflow, 'scroll');
    const trigger = container.querySelector('.mobileOptionsButton');
    const settleOpen = () => act(() => new Promise(resolve => setTimeout(resolve, 80)));
    const settleClose = () => act(() => new Promise(resolve => setTimeout(resolve, 230)));
    for (const close of ['cancel', 'backdrop', 'escape', 'touch', 'pointer']) {
      await act(async () => trigger.click());
      await settleOpen();
      const sheet = document.querySelector('.rowActionSheet');
      assert.ok(sheet, 'action sheet is mounted');
      assert.equal(sheet.getAttribute('role'), 'dialog');
      const layer = sheet.parentElement;
      assert.ok(layer.classList.contains('isOpen'), 'sheet becomes visible without opening the visibility picker');
      assert.equal(layer.hasAttribute('inert'), false, 'menu accepts input');
      assert.equal(trigger.getAttribute('aria-expanded'), 'true');
      assert.equal(document.body.style.overflow, 'hidden');
      assert.ok([...sheet.querySelectorAll('button')].some(button => button.textContent === (kind === 'video' ? 'adminEditVideo' : kind === 'playlist' ? 'adminEditPlaylist' : 'adminEdit')));
      sheet.getBoundingClientRect = () => ({ height: 400 });
      const handle = sheet.querySelector('.rowActionSheetHandle');
      assert.ok(handle, 'each action sheet exposes a drag handle');
      const touch = (type, x, y, time) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        const point = { identifier: 1, clientX: x, clientY: y };
        event.touches = ['touchend', 'touchcancel'].includes(type) ? [] : [point];
        event.changedTouches = [point];
        Object.defineProperty(event, 'timeStamp', { value: time });
        handle.dispatchEvent(event);
      };
      if (close === 'touch') {
        await act(async () => {
          touch('touchstart', 40, 100, 0);
          touch('touchmove', 40, 125, 200);
          assert.equal(sheet.style.getPropertyValue('--sheet-drag-y'), '25px', 'sheet follows the drag');
          touch('touchend', 40, 125, 210);
          assert.equal(sheet.style.getPropertyValue('--sheet-drag-y'), '', 'short slow drag snaps back');
          touch('touchstart', 40, 100, 300);
          touch('touchmove', 200, 140, 500);
          touch('touchend', 200, 140, 510);
          assert.equal(sheet.style.getPropertyValue('--sheet-drag-y'), '', 'horizontal gesture does not move the sheet');
          touch('touchstart', 40, 100, 600);
          touch('touchmove', 40, 250, 800);
          touch('touchcancel', 40, 250, 810);
          assert.equal(sheet.style.getPropertyValue('--sheet-drag-y'), '', 'cancelled drag snaps back');
        });
        assert.equal(trigger.getAttribute('aria-expanded'), 'true');
      }
      await act(async () => {
        if (close === 'touch') {
          touch('touchstart', 40, 100, 900);
          touch('touchmove', 40, 250, 1100);
          touch('touchend', 40, 250, 1110);
        } else if (close === 'pointer') {
          let captured = false;
          sheet.hasPointerCapture = () => captured;
          sheet.setPointerCapture = () => { captured = true; };
          sheet.releasePointerCapture = () => { captured = false; };
          for (const [type, y, time] of [['pointerdown', 100, 0], ['pointermove', 250, 200], ['pointerup', 250, 210]]) {
            const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: 40, clientY: y, button: 0 });
            Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' }, isPrimary: { value: true }, timeStamp: { value: time } });
            handle.dispatchEvent(event);
          }
          assert.equal(captured, false);
        } else if (close === 'cancel') [...sheet.querySelectorAll('button')].find(button => button.textContent === 'adminCancel').click();
        else if (close === 'backdrop') layer.click();
        else document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      assert.equal(layer.hasAttribute('inert'), true, 'closing menu no longer accepts input');
      assert.equal(trigger.getAttribute('aria-expanded'), 'false');
      assert.equal(document.body.style.overflow, 'scroll');
      await settleClose();
      assert.equal(document.querySelector('.rowActionSheet'), null);
    }
  });
}

for (const mode of ['live', 'dvr']) {
  test(`live watch preserves sound and playback through background and focus URL renewal (${mode})`, async t => {
    const container = dom(t);
    const live = { id: 'live-1', title: 'Live broadcast', status: 'live', mux_status: 'active' };
    let playback = { mux_playback_id: 'stream-1', playback_mode: mode, stream_url: 'https://stream.example/live?token=1' };
    let player;
    let playerProps;
    let mounts = 0;
    const MockPlayer = React.forwardRef((props, ref) => {
      const element = React.useRef(null);
      if (!element.current) element.current = {
        currentTime: 42, paused: true, muted: false, volume: 1,
        seekable: { length: 1, start: () => 0, end: () => 100 },
        play() { this.paused = false; return Promise.resolve(); },
        pause() { this.paused = true; },
      };
      React.useImperativeHandle(ref, () => element.current, []);
      React.useEffect(() => { mounts++; }, []);
      React.useLayoutEffect(() => {
        player = element.current;
        player.paused = true;
        player.currentTime = 100;
        // Mux's 'muted' autoplay mutes on each media source initialization.
        if (props.autoPlay === 'muted') { player.muted = true; void player.play(); }
        props.onLoadedMetadata?.();
        if (!player.paused) props.onPlaying?.();
      }, [props.src]);
      playerProps = props;
      return React.createElement('div', { 'data-testid': 'live-player' });
    });
    const load = modules({
      '~/i18n': i18n,
      '~/constants': { LiveSVG: null },
      './api': { canPlayLive: () => true, liveStatusKey: status => status },
      './useLiveStream': { useLivePlayback: () => ({ data: playback, dataUpdatedAt: 1, refetch() {} }) },
      './LivePlayer': { default: MockPlayer },
      './LiveStatus': { default: () => null },
      '@tanstack/react-query': { useQueryClient: () => ({ invalidateQueries() {} }) },
    });
    const LivePlaybackView = load('app/components/live/LivePlaybackView.tsx').default;
    const root = createRoot(container); container.mountedRoot = root;
    const render = () => root.render(React.createElement(LivePlaybackView, { live }));
    await act(render);
    const originalPlayer = player;
    assert.equal(player.muted, true, 'initial autoplay still respects browser policy');
    assert.equal(player.paused, false);
    assert.equal(playerProps.autoPlay, false, 'autoplay stops controlling sound after first playback');
    player.muted = false;
    player.volume = 0.37;
    player.currentTime = 42;

    let renewal = 1;
    const renew = () => { playback = { ...playback, stream_url: `https://stream.example/live?token=${++renewal}` }; render(); };
    const testWindow = window, testDocument = document;
    window.addEventListener('focus', renew);
    document.addEventListener('visibilitychange', renew);
    t.after(() => { testWindow.removeEventListener('focus', renew); testDocument.removeEventListener('visibilitychange', renew); });
    for (const visibility of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibility });
      await act(() => document.dispatchEvent(new Event('visibilitychange')));
      assert.equal(player, originalPlayer, 'renewal keeps the same player mounted');
      assert.equal(player.muted, false, `${visibility} renewal preserves unmuted sound`);
      assert.equal(player.volume, 0.37);
      assert.equal(player.paused, false);
      if (mode === 'dvr') assert.equal(player.currentTime, 42);
    }
    await act(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); });
    assert.equal(player.muted, false, 'switching applications preserves sound');
    assert.equal(player.volume, 0.37);
    assert.equal(mounts, 1);

    player.muted = true;
    player.pause();
    await act(renew);
    assert.equal(player.muted, true, 'an intentional mute is preserved');
    assert.equal(player.paused, true, 'an intentional pause is preserved');
    assert.equal(player.volume, 0.37);

    playback = { ...playback, mux_playback_id: 'stream-2', stream_url: 'https://stream.example/new' };
    await act(render);
    assert.equal(mounts, 2, 'a different recording starts a new player');
    assert.equal(player.muted, true, 'new playback retains initial muted autoplay');
  });
}

for (const policy of ['public', 'signed']) {
  test(`live playback avoids reloads on focus and reconnect while its ${policy} URL is valid`, async t => {
    const container = dom(t);
    const { focusManager, onlineManager } = require('@tanstack/react-query');
    const originalNow = Date.now;
    let now = originalNow();
    Date.now = () => now;
    t.after(() => { Date.now = originalNow; focusManager.setFocused(undefined); onlineManager.setOnline(true); });
    focusManager.setFocused(true);
    let requests = 0;
    let sourceLoads = 0;
    let currentPlayback;
    let result;
    const live = { id: 'live-1', title: 'Live broadcast', video_id: 'recording-1',
      status: 'live', mux_status: 'active', playback_policy: policy };
    const MockPlayer = React.forwardRef((props, ref) => {
      const element = React.useRef({ paused: false, muted: false, volume: 0.4, currentTime: 0 });
      React.useImperativeHandle(ref, () => element.current, []);
      React.useEffect(() => { sourceLoads++; }, [props.src]);
      return React.createElement('div', { 'data-testid': 'live-player', 'data-src': props.src });
    });
    const load = modules({
      '~/i18n': i18n,
      '~/constants': { LiveSVG: null },
      '~/functions': { getToken: () => 'watch-token' },
      '~/API': { fetchFn: async () => {
        requests++;
        currentPlayback = { livestream_id: live.id, video_id: live.video_id,
          mux_playback_id: 'stream-1', playback_policy: policy, playback_mode: 'live',
          stream_url: `https://stream.example/live?token=${requests}`,
          tokens: policy === 'signed' ? { playback: 'signed-token' } : {},
          expires_at: policy === 'signed' ? (now + 3600000) / 1000 : null };
        return currentPlayback;
      } },
      './LivePlayer': { default: MockPlayer },
      './LiveStatus': { default: () => null },
    });
    const hooks = load('app/components/live/useLiveStream.ts');
    const View = load('app/components/live/LivePlaybackView.tsx').default;
    function Watch() {
      result = hooks.useLivePlayback(live);
      return React.createElement(View, { live });
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    t.after(() => client.clear());
    const root = createRoot(container); container.mountedRoot = root;
    const render = () => root.render(React.createElement(QueryClientProvider, { client }, React.createElement(Watch)));
    await act(render);
    await waitForUpdates();
    assert.equal(requests, 1, 'initial playback is fetched once');
    assert.equal(sourceLoads, 1);
    const initialNode = container.querySelector('[data-testid="live-player"]');
    const initialSrc = initialNode.getAttribute('data-src');
    const returnToTab = async () => {
      await act(() => focusManager.setFocused(false));
      await act(() => focusManager.setFocused(true));
      await waitForUpdates();
    };
    for (let attempt = 0; attempt < 3; attempt++) await returnToTab();
    await act(() => onlineManager.setOnline(false));
    await act(() => onlineManager.setOnline(true));
    await waitForUpdates();
    assert.equal(requests, 1, 'focus and reconnect do not request another healthy playback URL');
    assert.equal(sourceLoads, 1, 'the video source has not reloaded');
    assert.equal(container.querySelector('[data-testid="live-player"]'), initialNode);
    assert.equal(initialNode.getAttribute('data-src'), initialSrc);

    const playbackQuery = client.getQueryCache().getAll().find(query => query.queryKey[0] === 'live-playback');
    assert.equal(playbackQuery.options.refetchInterval(playbackQuery), policy === 'signed' ? 3540000 : false,
      'background renewal is scheduled just before token expiry');
    if (policy === 'signed') {
      now += 3570000; // 30 seconds before expiry; background timers may have been throttled.
      await returnToTab();
      assert.equal(requests, 2, 'returning with an expiring token renews it');
      assert.equal(sourceLoads, 2, 'only the necessary renewal replaces the video source');
      assert.equal(container.querySelector('[data-testid="live-player"]'), initialNode);
      assert.notEqual(initialNode.getAttribute('data-src'), initialSrc);
      await returnToTab();
      assert.equal(requests, 2, 'the renewed URL remains reusable');
      now += 3570000;
      await act(() => onlineManager.setOnline(false));
      await act(() => onlineManager.setOnline(true));
      await waitForUpdates();
      assert.equal(requests, 3, 'network recovery also renews an expiring token');
    } else {
      now += 86400000;
      await returnToTab();
      assert.equal(requests, 1, 'public playback does not expire');
    }

    // Stream/recording changes must still request their own playback source.
    live.video_id = 'recording-2';
    const beforeSwitch = requests;
    await act(render);
    await waitForUpdates();
    assert.equal(requests, beforeSwitch + 1);
    assert.equal(result.data.video_id, 'recording-2');
    live.status = 'ended';
    const beforeEnd = requests;
    await act(render);
    await waitForUpdates();
    assert.equal(requests, beforeEnd, 'ended streams do not request playback');
    assert.equal(container.querySelector('[data-testid="live-player"]'), null);
  });
}

test('replacing a video requires confirmation before sending the selected file and audio settings', async t => {
  const container = dom(t);
  const file = new window.File(['video bytes'], 'new.mp4', { type: 'video/mp4' });
  const requests = [];
  const transfers = [];
  let job = null;
  let completions = 0;
  let finishUpload;
  const previousXhr = globalThis.XMLHttpRequest;
  globalThis.XMLHttpRequest = class {
    upload = {};
    open(method, url) { this.method = method; this.url = url; }
    send(body) {
      transfers.push([this.method, this.url, body]);
      this.status = 200;
      this.upload.onprogress({ lengthComputable: true, loaded: 3, total: 4 });
      finishUpload = () => this.onload();
    }
  };
  t.after(() => { if (previousXhr) globalThis.XMLHttpRequest = previousXhr; else delete globalThis.XMLHttpRequest; });
  window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  const client = new QueryClient();
  const load = modules({
    '~/i18n': { useI18n: () => ({ locale: 'en', t: (key, params) => params ? JSON.stringify(params) : key }) },
    '~/constants': { MUX_SPOKEN_LANGUAGES: [{ code: 'en', name: 'English' }] },
    './localVideoEditor': { default: ({ file }) => file.name },
    './videoRecorder': { default: () => null },
    '~/API': { fetchFn: async ({ route, options }) => {
      assert.equal(route, 'api/video-moderation/test-video/replace-video');
      assert.equal(options.headers.Authorization, 'Bearer test-token');
      if (options.method !== 'POST') return { replacement: job };
      requests.push(JSON.parse(options.body));
      job = { id: 'replacement', status: 'preparing' };
      return { replacement_id: job.id, upload: { upload_url: 'https://upload.example/test' } };
    } },
  });
  const options = load('app/components/uploadPage/videoUploadOptions.tsx').videoUploadOptions;
  assert.deepEqual(options('none', false), { generate_subtitles: false, normalize_audio: false });
  assert.deepEqual(options('auto', true), { generate_subtitles: true, language_code: 'auto', normalize_audio: true });
  assert.deepEqual(options('en', false), { generate_subtitles: true, language_code: 'en', language_name: 'English', normalize_audio: false });
  const { ReplaceVideoFile } = load('app/components/editVideoPage/replaceVideoFile.tsx');
  const root = createRoot(container); container.mountedRoot = root;
  await act(async () => root.render(React.createElement(QueryClientProvider, { client },
    React.createElement(ReplaceVideoFile, { videoId: 'test-video', title: 'Original', token: 'test-token', onCompleted: () => completions++ }))));
  const click = el => act(async () => el.click());
  const dialogs = () => Array.from(document.querySelectorAll('dialog'));
  const change = () => dialogs().at(-1).querySelector('.uploadBtn');
  await click(container.querySelector('button'));
  assert.equal(change().disabled, true);
  const input = dialogs()[0].querySelector('input[type=file]');
  Object.defineProperty(input, 'files', { value: [file] });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
  await click(dialogs()[0].querySelector('input[type=checkbox]'));
  await click(change());
  assert.equal(dialogs().length, 2);
  assert.match(dialogs()[1].textContent, /new\.mp4/);
  assert.match(dialogs()[1].textContent, /Original/);
  await click(dialogs()[1].querySelector('.cancelBtn'));
  await act(() => new Promise(resolve => setTimeout(resolve, 220)));
  assert.equal(dialogs().length, 1);
  assert.deepEqual(requests, []);
  assert.deepEqual(transfers, []);
  await click(change());
  await click(change());
  await waitForUpdates();
  assert.deepEqual(requests, [{ normalize_audio: true, generate_subtitles: false }]);
  assert.deepEqual(transfers, [['PUT', 'https://upload.example/test', file]]);
  assert.equal(dialogs().length, 1);
  assert.equal(dialogs()[0].querySelector('[role="progressbar"]').getAttribute('aria-valuenow'), '75');
  assert.match(dialogs()[0].textContent, /new\.mp4/);
  assert.equal(dialogs()[0].querySelector('.videoFilePicker'), null);
  await act(async () => finishUpload());
  await waitForUpdates();
  assert.equal(dialogs().length, 0);
  assert.match(container.querySelector('[role="status"]').textContent, /processingReplacementFile/);
  assert.match(container.querySelector('[role="status"]').textContent, /new\.mp4/);
  assert.equal(completions, 0);
  assert.equal(container.querySelector('button').disabled, true);
  job = { ...job, status: 'completed' };
  await act(async () => client.invalidateQueries({ queryKey: ['video-replacement'] }));
  await waitForUpdates();
  assert.equal(completions, 1);
  assert.equal(container.querySelector('button').disabled, false);
});

test('PageLoader shows immediately on Link/useNavigate route transitions and settles when pathname updates', async t => {
  const container = dom(t);
  window.history.replaceState(null, '', '/my-videos');
  let pathname = '/my-videos';
  const pushed = [];
  const NextLink = React.forwardRef(function FakeNextLink({ href, onNavigate, onClick, children, ...props }, ref) {
    return React.createElement('a', {
      ...props, ref, href,
      onClick: event => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        let cancelled = false;
        onNavigate?.({ preventDefault: () => { cancelled = true; } });
        if (!cancelled) pushed.push(href);
      },
    }, children);
  });
  const routerApi = modules({
    'next/navigation': {
      usePathname: () => pathname,
      useRouter: () => ({ push: href => pushed.push(href), replace: href => pushed.push(href), back: () => {} }),
      useParams: () => ({}),
      useSearchParams: () => new URLSearchParams(),
    },
    'next/link': { default: NextLink },
  })('next/react-router.tsx');
  const PageLoader = modules({
    '@tanstack/react-query': { useIsFetching: () => 0 },
    'react-router': routerApi,
  })('app/components/loaders/pageLoader.tsx').default;
  let triggerNavigate;
  function App() {
    triggerNavigate = routerApi.useNavigate();
    return React.createElement(React.Fragment, null,
      React.createElement(PageLoader),
      React.createElement(routerApi.Link, { to: '/my-posts', id: 'to-posts' }, 'Posts'),
      React.createElement(routerApi.Link, { to: '/my-videos', id: 'to-same' }, 'Same'),
    );
  }
  const root = createRoot(container); container.mountedRoot = root;
  const render = () => act(async () => root.render(React.createElement(App)));
  const wait = ms => act(() => new Promise(resolve => setTimeout(resolve, ms)));
  await render();
  const loader = () => container.querySelector('.fetchLoader');
  assert.equal(loader().classList.contains('displayNone'), true);

  // Clicking the current page does not start the loader.
  await act(async () => container.querySelector('#to-same').click());
  await wait(20);
  assert.equal(loader().classList.contains('displayNone'), true);

  // Clicking a different route starts the loader before pathname changes.
  await act(async () => container.querySelector('#to-posts').click());
  assert.equal(loader().classList.contains('displayNone'), false);
  await wait(20);
  assert.equal(loader().classList.contains('show'), true);
  assert.equal(loader().querySelector('span').style.transform, 'scaleX(0.7)');

  // When pathname changes, navigation finishes: loader hits 100%, then fades and hides.
  pathname = '/my-posts';
  window.history.replaceState(null, '', '/my-posts');
  await render();
  assert.equal(loader().querySelector('span').style.transform, 'scaleX(1)');
  await wait(600);
  assert.equal(loader().classList.contains('displayNone'), true);

  // Programmatic navigation starts the loader; shallow navigation does not.
  await act(async () => triggerNavigate('/my-posts?tab=1', { shallow: true }));
  await wait(20);
  assert.equal(loader().classList.contains('displayNone'), true);
  await act(async () => triggerNavigate('/my-collections'));
  await wait(20);
  assert.equal(loader().classList.contains('show'), true);

  // Clicking the current route while pending cancels the loading state cleanly.
  pathname = '/my-posts';
  window.history.replaceState(null, '', '/my-posts');
  await act(async () => triggerNavigate('/my-posts'));
  assert.equal(loader().querySelector('span').style.transform, 'scaleX(1)');
  await wait(600);
  assert.equal(loader().classList.contains('displayNone'), true);
});

test('LoginRequiredHost opens centered OptiFlowz account prompt, links to login with redirect, and closes on Cancel or Escape', async t => {
  const container = dom(t);
  const load = modules({
    '~/i18n': i18n,
    '~/constants': { CloseSVG: null },
    '~/changeables': { BRAND_NAME: 'OptiFlowz', LOGO: '/logo.webp', LOGIN_BACKGROUND_IMAGE: '/bg.webp' },
    'react-router': { Link: ({ to, children, ...props }) => React.createElement('a', { href: to, ...props }, children) },
  });
  const { LoginRequiredHost, promptLoginRequired } = load('app/components/authPrompt/loginRequiredModal.tsx');
  const root = createRoot(container);
  container.mountedRoot = root;
  await act(async () => root.render(React.createElement(LoginRequiredHost)));
  assert.equal(document.querySelector('[role="dialog"]'), null);

  await act(async () => promptLoginRequired('/video/abc?time=30'));
  const dialog = document.querySelector('[role="dialog"]');
  assert.ok(dialog);
  assert.match(dialog.textContent, /OptiFlowz/);
  assert.match(dialog.textContent, /loginRequiredTitle/);
  const loginLink = [...dialog.querySelectorAll('a')].find(a => a.textContent === 'login');
  assert.equal(loginLink.getAttribute('href'), '/login?redirect=%2Fvideo%2Fabc%3Ftime%3D30');

  const cancelBtn = [...dialog.querySelectorAll('button')].find(b => b.textContent === 'cancel');
  await act(async () => cancelBtn.click());
  await waitForUpdates();
  assert.equal(document.querySelector('[role="dialog"]'), null);

  await act(async () => promptLoginRequired('/videos/1'));
  assert.ok(document.querySelector('[role="dialog"]'));
  await act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })));
  await waitForUpdates();
  assert.equal(document.querySelector('[role="dialog"]'), null);
});

test('OptiFlowz guest video and live clicks check the API: 401/403 opens modal, 200 navigates without modal', async t => {
  const container = dom(t);
  const win = window;
  const prompted = [];
  const navigations = [];
  const probed = [];
  let apiStatus = 401;
  const onPrompt = event => prompted.push(event.detail?.returnTo);
  win.addEventListener('app:login-required', onPrompt);
  t.after(() => win.removeEventListener('app:login-required', onPrompt));

  const load = modules({
    '~/i18n': i18n,
    '~/API': {
      fetchFn: async ({ route, handleUnauthorizedLocally }) => {
        probed.push({ route, handleUnauthorizedLocally });
        if (apiStatus >= 400) throw Object.assign(new Error('Unauthorized'), { status: apiStatus });
        return { id: 'ok' };
      },
    },
    '~/functions': { getToken: () => null, formatDuration: () => '1:00' },
    '~/auth/session': { getToken: () => null },
    '~/constants': { LibrarySVG: null, LockSVG: null },
    '~/context': { CurrentNavContext: React.createContext({ setCurrentNav: () => {} }) },
    '~/components/contentInfo': { default: () => null },
    '~/components/shared/videoMedia': { getVideoThumbnail: v => v?.thumbnail_url },
    '~/components/shared/useDelayedHoverPreview': { useDelayedHoverPreview: () => ({ isActive: false, requested: false, start: () => {}, cancel: () => {} }) },
    '~/components/shared/videoLockOverlay': { VideoLockOverlay: () => null },
    '~/authorization/videoAudience': { isRoleLocked: () => false },
    '../live/LiveStatus': { default: () => null },
    'react-router': {
      Link: ({ to, children, onClick, preventScrollReset: _p, ...props }) => React.createElement('a', { href: to, onClick, ...props }, children),
      useNavigate: () => to => navigations.push(to),
    },
  });
  const Item = load('app/components/itemSlider/item.tsx').default;
  const root = createRoot(container);
  container.mountedRoot = root;

  await act(async () => root.render(React.createElement(React.Fragment, null,
    React.createElement(Item, { props: { id: 'v-1', title: 'Video 1', duration_seconds: 60, people: [], thumbnail_url: '/t.webp', view_count: 1, created_at: '2026-01-01', uploader_name: 'OptiFlowz', progress_seconds: 0, percentage_watched: 0 } }),
    React.createElement(Item, { props: { id: 'l-1', title: 'Live 1', duration_seconds: 0, people: [], thumbnail_url: '/t.webp', view_count: 1, created_at: '2026-01-01', uploader_name: 'OptiFlowz', progress_seconds: 0, percentage_watched: 0 }, href: '/live/l-1', live: { status: 'live' } }),
  )));
  const links = container.querySelectorAll('a');

  // When API requires auth (401/403), modal opens and no navigation happens.
  await act(async () => { links[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })); });
  await waitForUpdates();
  assert.deepEqual(probed, [{ route: 'api/videos/v-1', handleUnauthorizedLocally: true }]);
  assert.deepEqual(prompted, ['/video/v-1']);
  assert.deepEqual(navigations, []);

  apiStatus = 403;
  await act(async () => { links[1].dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })); });
  await waitForUpdates();
  assert.deepEqual(probed.at(-1), { route: 'api/live-streams/l-1', handleUnauthorizedLocally: true });
  assert.deepEqual(prompted, ['/video/v-1', '/live/l-1']);
  assert.deepEqual(navigations, []);

  // When API allows anonymous access (200), navigates directly without opening the modal.
  apiStatus = 200;
  prompted.length = 0;
  await act(async () => { links[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })); });
  await waitForUpdates();
  assert.deepEqual(prompted, []);
  assert.deepEqual(navigations, ['/video/v-1']);
});
