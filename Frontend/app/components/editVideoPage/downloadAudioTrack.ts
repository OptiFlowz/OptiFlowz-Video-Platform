// A track URL points to HLS, so saving the URL directly would only save a playlist.
// To make downloads fast, we resolve master playlists to the smallest audio-carrying
// rendition (audio-only when available, otherwise lowest-bandwidth muxed variant) and
// prefetch media segments in parallel with a bounded memory window.
import {
  BufferSource,
  BufferTarget,
  Conversion,
  CustomPathedSource,
  HLS_FORMATS,
  Input,
  Mp4OutputFormat,
  Output,
  UrlSource,
} from "mediabunny";

const MAX_CONCURRENT_SEGMENTS = 16;
const MAX_PREFETCH_AHEAD = 32;
const MAX_BUFFERED_BYTES = 48 * 1024 * 1024;
const RETRY_DELAYS_MS = [250, 750, 1500];
const MAX_RETRY_AFTER_MS = 5000;

const VIDEO_CODEC_PREFIXES = ["avc1", "avc3", "hvc1", "hev1", "vp08", "vp09", "vp8", "vp9", "av01", "mp4v", "dvh1", "dvhe", "dva1", "dvav"];
const AUDIO_CODEC_PREFIXES = ["mp4a", "ac-3", "ec-3", "opus", "flac", "mp3", "vorbis", "alac", "ulaw", "alaw", "mlpa"];
const VARIABLE_REFERENCE = /\{\$([A-Za-z0-9_-]+)\}/g;

type AttributeMap = Record<string, string>;

type ResolvedMediaPlaylist = {
  playlistUrl: string;
  playlistText: string;
  fromMaster: boolean;
};

type ParsedMediaPlaylist = {
  initUrls: string[];
  keyUrls: string[];
  segments: Array<{ url: string; duration: number }>;
  hasByteRange: boolean;
};

function normalizeKey(url: string, baseUrl?: string): string {
  try {
    return baseUrl ? new URL(url, baseUrl).href : new URL(url).href;
  } catch {
    return url;
  }
}

function resolveHlsUrl(baseUrl: string, relativeUri: string): string {
  if (relativeUri.includes("://")) return relativeUri;
  try {
    return new URL(relativeUri, baseUrl).href;
  } catch {
    return relativeUri;
  }
}

function parseAttributes(raw: string, vars?: Map<string, string>): AttributeMap {
  const attrs: AttributeMap = {};
  let key = "";
  let value = "";
  let inValue = false;
  let inQuotes = false;
  let quoted = false;

  const flush = () => {
    const name = key.trim().toLowerCase();
    if (name) {
      const shouldSub = vars && (quoted || value.startsWith("0x") || value.startsWith("0X"));
      attrs[name] = shouldSub ? substituteVars(value, vars) : value;
    }
    key = "";
    value = "";
    inValue = false;
    quoted = false;
  };

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"') {
      if (inValue && !inQuotes && value.length === 0) quoted = true;
      inQuotes = !inQuotes;
    } else if (ch === "=" && !inValue && !inQuotes) {
      inValue = true;
    } else if (ch === "," && !inQuotes) {
      flush();
    } else if (inValue) {
      value += ch;
    } else {
      key += ch;
    }
  }
  flush();
  return attrs;
}

function substituteVars(text: string, vars: Map<string, string>): string {
  if (!vars.size || !text.includes("{$")) return text;
  return text.replaceAll(VARIABLE_REFERENCE, (match, name: string) => vars.get(name) ?? match);
}

function applyDefineTag(raw: string, playlistUrl: string, vars: Map<string, string>, imported?: Map<string, string> | null) {
  const attrs = parseAttributes(raw, vars);
  if (attrs.name !== undefined && attrs.value !== undefined) {
    vars.set(attrs.name, attrs.value);
  } else if (attrs.import !== undefined && imported?.has(attrs.import)) {
    vars.set(attrs.import, imported.get(attrs.import)!);
  } else if (attrs.queryparam !== undefined) {
    try {
      const paramValue = new URL(playlistUrl).searchParams.get(attrs.queryparam);
      if (paramValue !== null) vars.set(attrs.queryparam, paramValue);
    } catch {
      // Ignore malformed URL
    }
  }
}

function inlineImportedDefines(playlistText: string, imported: Map<string, string>): string {
  if (!imported.size || !playlistText.includes("IMPORT=")) return playlistText;
  return playlistText.split(/\r?\n/).map(line => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("#EXT-X-DEFINE:")) return line;
    const attrs = parseAttributes(trimmed.slice("#EXT-X-DEFINE:".length));
    if (attrs.import && imported.has(attrs.import)) {
      const val = imported.get(attrs.import)!.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
      return `#EXT-X-DEFINE:NAME="${attrs.import}",VALUE="${val}"`;
    }
    return line;
  }).join("\n");
}

function classifyCodecs(codecsAttr?: string) {
  if (!codecsAttr) return { hasAudio: false, hasVideo: false, audioCodec: null as string | null, specified: false };
  const codecs = codecsAttr.split(",").map(c => c.trim().toLowerCase()).filter(Boolean);
  let audioCodec: string | null = null;
  let hasVideo = false;
  for (const codec of codecs) {
    if (VIDEO_CODEC_PREFIXES.some(prefix => codec === prefix || codec.startsWith(prefix + "."))) {
      hasVideo = true;
    } else if (AUDIO_CODEC_PREFIXES.some(prefix => codec === prefix || codec.startsWith(prefix + "."))) {
      audioCodec ??= codec;
    }
  }
  return { hasAudio: audioCodec !== null, hasVideo, audioCodec, specified: codecs.length > 0 };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function retryDelayFromResponse(response: Response, attempt: number): number {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
    }
  }
  return RETRY_DELAYS_MS[attempt] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
}

async function fetchWithRetry(url: string, signal: AbortSignal): Promise<Response> {
  let attempt = 0;
  while (true) {
    signal.throwIfAborted();
    try {
      const response = await fetch(url, { credentials: "omit", signal });
      if (response.ok) return response;
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      if (retryable && attempt < RETRY_DELAYS_MS.length) {
        const delay = retryDelayFromResponse(response, attempt);
        void response.body?.cancel().catch(() => {});
        attempt++;
        await sleep(delay, signal);
        continue;
      }
      throw new Error(`HTTP ${response.status} fetching ${url}`);
    } catch (err) {
      if (signal.aborted) throw signal.reason;
      if (attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt++], signal);
        continue;
      }
      throw err;
    }
  }
}

async function fetchBytesWithRetry(url: string, signal: AbortSignal): Promise<Uint8Array> {
  let attempt = 0;
  while (true) {
    const response = await fetchWithRetry(url, signal);
    try {
      return new Uint8Array(await response.arrayBuffer());
    } catch (err) {
      if (signal.aborted) throw signal.reason;
      if (attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt++], signal);
        continue;
      }
      throw err;
    }
  }
}

function isLikelyBinaryMediaResponse(url: string, response: Response): boolean {
  const type = (response.headers.get("content-type") ?? "").toLowerCase().split(";")[0].trim();
  if (!type || type.includes("mpegurl") || type.startsWith("text/")) return false;
  try {
    const pathname = new URL(response.url || url).pathname.toLowerCase();
    if (pathname.endsWith(".m3u8") || pathname.endsWith(".m3u")) return false;
  } catch {
    // Ignore malformed URL
  }
  return type.startsWith("audio/") || type.startsWith("video/") || type === "application/octet-stream";
}

function pickBest<T>(items: T[], compare: (a: T, b: T) => number): T {
  let best = items[0];
  for (let i = 1; i < items.length; i++) {
    if (compare(items[i], best) < 0) best = items[i];
  }
  return best;
}

function selectTargetVariantUrl(lines: string[], baseUrl: string, vars: Map<string, string>): string | null {
  type AudioMedia = { uri: string; groupId: string; isDefault: boolean; autoSelect: boolean; order: number };
  type Variant = {
    uri: string;
    bandwidth: number;
    effectiveBandwidth: number;
    hasResolution: boolean;
    audioGroup: string | null;
    codecs: ReturnType<typeof classifyCodecs>;
    order: number;
  };

  const audioMedias: AudioMedia[] = [];
  const variants: Variant[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("#EXT-X-DEFINE:")) {
      applyDefineTag(line.slice("#EXT-X-DEFINE:".length), baseUrl, vars);
    } else if (line.startsWith("#EXT-X-MEDIA:")) {
      const attrs = parseAttributes(line.slice("#EXT-X-MEDIA:".length), vars);
      if (attrs.type?.toUpperCase() === "AUDIO" && attrs.uri) {
        audioMedias.push({
          uri: resolveHlsUrl(baseUrl, attrs.uri),
          groupId: attrs["group-id"] ?? "",
          isDefault: attrs.default?.toUpperCase() === "YES",
          autoSelect: attrs.autoselect?.toUpperCase() === "YES" || attrs.default?.toUpperCase() === "YES",
          order: audioMedias.length,
        });
      }
    } else if (line.startsWith("#EXT-X-STREAM-INF:")) {
      const attrs = parseAttributes(line.slice("#EXT-X-STREAM-INF:".length), vars);
      let nextUri: string | undefined;
      while (++i < lines.length) {
        const candidate = lines[i];
        if (!candidate || candidate.startsWith("#")) continue;
        nextUri = substituteVars(candidate, vars);
        break;
      }
      if (!nextUri) break;
      const bandwidth = Number(attrs.bandwidth);
      const avgBandwidth = Number(attrs["average-bandwidth"]);
      const effectiveBandwidth = Number.isFinite(avgBandwidth) && avgBandwidth > 0
        ? avgBandwidth
        : (Number.isFinite(bandwidth) && bandwidth > 0 ? bandwidth : Infinity);
      variants.push({
        uri: resolveHlsUrl(baseUrl, nextUri),
        bandwidth: Number.isFinite(bandwidth) && bandwidth > 0 ? bandwidth : effectiveBandwidth,
        effectiveBandwidth,
        hasResolution: Boolean(attrs.resolution),
        audioGroup: attrs.audio ?? null,
        codecs: classifyCodecs(attrs.codecs),
        order: variants.length,
      });
    }
  }

  // 1. Prefer a dedicated audio-only #EXT-X-MEDIA rendition (zero video bytes).
  if (audioMedias.length > 0) {
    const highestVariant = variants.length > 0
      ? pickBest(variants, (a, b) => b.bandwidth - a.bandwidth)
      : undefined;
    const preferredGroup = highestVariant?.audioGroup ?? null;
    const bestAudio = pickBest(audioMedias, (a, b) =>
      Number(b.isDefault) - Number(a.isDefault)
      || Number(b.autoSelect) - Number(a.autoSelect)
      || Number(b.groupId === preferredGroup) - Number(a.groupId === preferredGroup)
      || a.order - b.order,
    );
    return bestAudio.uri;
  }

  if (variants.length === 0) return null;

  // 2. Prefer an audio-only #EXT-X-STREAM-INF variant if one exists (highest audio bitrate).
  const audioOnlyVariants = variants.filter(v => v.codecs.hasAudio && !v.codecs.hasVideo && !v.hasResolution);
  if (audioOnlyVariants.length > 0) {
    return pickBest(audioOnlyVariants, (a, b) => b.effectiveBandwidth - a.effectiveBandwidth || a.order - b.order).uri;
  }

  // 3. Muxed video+audio variants: exclude video-only variants and pick the lowest bandwidth
  //    (on Mux and standard ABR ladders, all rungs carry the same audio track while video is 10-20x smaller).
  const withAudio = variants.filter(v => !v.codecs.specified || v.codecs.hasAudio || v.audioGroup !== null);
  const candidates = withAudio.length > 0 ? withAudio : variants;
  const highestAudioCodec = pickBest(candidates, (a, b) => b.bandwidth - a.bandwidth).codecs.audioCodec;
  const matchingCodec = highestAudioCodec
    ? candidates.filter(v => v.codecs.audioCodec === highestAudioCodec)
    : candidates;
  const pool = matchingCodec.length > 0 ? matchingCodec : candidates;
  return pickBest(pool, (a, b) => a.effectiveBandwidth - b.effectiveBandwidth || a.order - b.order).uri;
}

async function resolveBestAudioMediaPlaylist(url: string, signal: AbortSignal): Promise<ResolvedMediaPlaylist | null> {
  const response = await fetchWithRetry(url, signal);
  if (isLikelyBinaryMediaResponse(url, response)) {
    void response.body?.cancel().catch(() => {});
    return null;
  }
  const playlistUrl = response.url || url;
  const rawText = (await response.text()).replace(/^\uFEFF/, "");
  const lines = rawText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines[0] !== "#EXTM3U") return null;

  if (lines.some(line => line.startsWith("#EXTINF:"))) {
    return { playlistUrl, playlistText: rawText, fromMaster: false };
  }

  if (!lines.some(line => line.startsWith("#EXT-X-STREAM-INF:"))) {
    return null;
  }

  const masterVars = new Map<string, string>();
  const targetUrl = selectTargetVariantUrl(lines, playlistUrl, masterVars);
  if (!targetUrl) return null;

  const mediaResponse = await fetchWithRetry(targetUrl, signal);
  const mediaUrl = mediaResponse.url || targetUrl;
  const rawMediaText = (await mediaResponse.text()).replace(/^\uFEFF/, "");
  const mediaLines = rawMediaText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (mediaLines[0] !== "#EXTM3U" || !mediaLines.some(line => line.startsWith("#EXTINF:"))) {
    return null;
  }

  const mediaText = inlineImportedDefines(rawMediaText, masterVars);
  return { playlistUrl: mediaUrl, playlistText: mediaText, fromMaster: true };
}

function parseMediaPlaylist(playlistText: string, playlistUrl: string): ParsedMediaPlaylist {
  const vars = new Map<string, string>();
  const initUrls: string[] = [];
  const initSeen = new Set<string>();
  const keyUrls: string[] = [];
  const keySeen = new Set<string>();
  const segments: Array<{ url: string; duration: number }> = [];
  let hasByteRange = false;
  let pendingDuration: number | null = null;

  for (const rawLine of playlistText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#EXT-X-DEFINE:")) {
      applyDefineTag(line.slice("#EXT-X-DEFINE:".length), playlistUrl, vars);
    } else if (line.startsWith("#EXT-X-BYTERANGE:")) {
      hasByteRange = true;
    } else if (line.startsWith("#EXT-X-MAP:")) {
      const attrs = parseAttributes(line.slice("#EXT-X-MAP:".length), vars);
      if (attrs.byterange) hasByteRange = true;
      if (attrs.uri) {
        const resolved = resolveHlsUrl(playlistUrl, attrs.uri);
        const key = normalizeKey(resolved);
        if (!initSeen.has(key)) {
          initSeen.add(key);
          initUrls.push(resolved);
        }
      }
    } else if (line.startsWith("#EXT-X-KEY:")) {
      const attrs = parseAttributes(line.slice("#EXT-X-KEY:".length), vars);
      if (attrs.method?.toUpperCase() === "AES-128" && attrs.uri && !attrs.uri.toLowerCase().startsWith("data:")) {
        const resolved = resolveHlsUrl(playlistUrl, attrs.uri);
        const key = normalizeKey(resolved);
        if (!keySeen.has(key)) {
          keySeen.add(key);
          keyUrls.push(resolved);
        }
      }
    } else if (line.startsWith("#EXTINF:")) {
      const body = line.slice("#EXTINF:".length);
      const comma = body.indexOf(",");
      const duration = Number(comma === -1 ? body : body.slice(0, comma));
      pendingDuration = Number.isFinite(duration) && duration >= 0 ? duration : 0;
    } else if (!line.startsWith("#") && pendingDuration !== null) {
      const resolved = resolveHlsUrl(playlistUrl, substituteVars(line, vars));
      segments.push({ url: resolved, duration: pendingDuration });
      pendingDuration = null;
    } else if (line === "#EXT-X-ENDLIST") {
      break;
    }
  }

  return { initUrls, keyUrls, segments, hasByteRange };
}

function createParallelHlsSource(
  playlistUrl: string,
  playlistText: string,
  parsed: ParsedMediaPlaylist,
  signal: AbortSignal,
  onDownloadProgress: (downloaded: number, total: number) => void,
) {
  const internalController = new AbortController();
  const onExternalAbort = () => internalController.abort(signal.reason);
  if (signal.aborted) {
    internalController.abort(signal.reason);
  } else {
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const playlistBytes = new TextEncoder().encode(playlistText);
  const pinnedKeys = new Set<string>([
    ...parsed.initUrls.map(u => normalizeKey(u)),
    ...parsed.keyUrls.map(u => normalizeKey(u)),
    ...(parsed.segments[0] ? [normalizeKey(parsed.segments[0].url)] : []),
  ]);

  const remainingUses = new Map<string, number>();
  const segmentWeightByKey = new Map<string, number>();
  for (const seg of parsed.segments) {
    const key = normalizeKey(seg.url);
    remainingUses.set(key, (remainingUses.get(key) ?? 0) + 1);
    segmentWeightByKey.set(key, (segmentWeightByKey.get(key) ?? 0) + 1);
  }

  type QueueItem = { url: string; key: string; priority: boolean; segmentIndex: number };
  const queue: QueueItem[] = [];
  const queuedKeys = new Set<string>();
  const enqueue = (url: string, priority: boolean, segmentIndex: number) => {
    const key = normalizeKey(url);
    if (queuedKeys.has(key)) return;
    queuedKeys.add(key);
    queue.push({ url, key, priority, segmentIndex });
  };
  for (const url of parsed.initUrls) enqueue(url, true, -1);
  for (const url of parsed.keyUrls) enqueue(url, true, -1);
  parsed.segments.forEach((seg, index) => enqueue(seg.url, index === 0, index));

  type CacheEntry = { promise: Promise<Uint8Array>; size: number };
  const entries = new Map<string, CacheEntry>();
  const countedDownloadKeys = new Set<string>();
  const totalSegments = parsed.segments.length;
  let downloadedSegments = 0;
  let consumedSegments = 0;
  let inFlightCount = 0;
  let bufferedBytes = 0;
  let nextQueueIndex = 0;

  const startFetch = (targetUrl: string, key: string): CacheEntry => {
    const existing = entries.get(key);
    if (existing) return existing;

    inFlightCount++;
    const entry: CacheEntry = { promise: undefined as unknown as Promise<Uint8Array>, size: 0 };
    entry.promise = fetchBytesWithRetry(targetUrl, internalController.signal).then(
      bytes => {
        inFlightCount = Math.max(0, inFlightCount - 1);
        if (entries.get(key) === entry) {
          entry.size = bytes.byteLength;
          if (!pinnedKeys.has(key)) bufferedBytes += bytes.byteLength;
        }
        const weight = segmentWeightByKey.get(key);
        if (weight && !countedDownloadKeys.has(key)) {
          countedDownloadKeys.add(key);
          downloadedSegments += weight;
          onDownloadProgress(downloadedSegments, totalSegments);
        }
        schedule();
        return bytes;
      },
      err => {
        inFlightCount = Math.max(0, inFlightCount - 1);
        schedule();
        throw err;
      },
    );
    // Prevent unhandled rejection warnings when a prefetched segment rejects before consumption or on abort.
    entry.promise.catch(() => {});
    entries.set(key, entry);
    return entry;
  };

  const schedule = () => {
    while (
      !internalController.signal.aborted
      && inFlightCount < MAX_CONCURRENT_SEGMENTS
      && nextQueueIndex < queue.length
    ) {
      const next = queue[nextQueueIndex];
      if (!next.priority) {
        const tooFarAhead = next.segmentIndex - consumedSegments >= MAX_PREFETCH_AHEAD;
        const memoryFull = bufferedBytes >= MAX_BUFFERED_BYTES && next.segmentIndex > consumedSegments;
        if (tooFarAhead || memoryFull) break;
      }
      nextQueueIndex++;
      startFetch(next.url, next.key);
    }
  };

  // Start prefetching init/key segments and the first batch immediately.
  schedule();

  const source = new CustomPathedSource(playlistUrl, async request => {
    if (request.isRoot) return new BufferSource(playlistBytes);
    if (internalController.signal.aborted) return new BufferSource(new Uint8Array(0));
    const key = normalizeKey(request.path, playlistUrl);
    const entry = entries.get(key) ?? startFetch(resolveHlsUrl(playlistUrl, request.path), key);
    let bytes: Uint8Array;
    try {
      bytes = await entry.promise;
    } catch (err) {
      // Mediabunny's CustomPathedSource._dispose() chains `.then(ref => ref.free())` without a
      // rejection handler, so returning an empty buffer on abort prevents an unhandled rejection
      // while the conversion still aborts immediately via `signal`.
      if (internalController.signal.aborted) return new BufferSource(new Uint8Array(0));
      throw err;
    }

    if (!pinnedKeys.has(key)) {
      const left = (remainingUses.get(key) ?? 1) - 1;
      remainingUses.set(key, left);
      if (left <= 0 && entries.get(key) === entry) {
        entries.delete(key);
        bufferedBytes = Math.max(0, bufferedBytes - entry.size);
      }
    }
    if (segmentWeightByKey.has(key)) {
      consumedSegments++;
    }
    schedule();
    return new BufferSource(bytes);
  });

  const dispose = () => {
    signal.removeEventListener("abort", onExternalAbort);
    internalController.abort(signal.aborted ? signal.reason : undefined);
    entries.clear();
    bufferedBytes = 0;
  };

  return { source, dispose };
}

async function convertInputToM4a(
  input: Input,
  signal: AbortSignal,
  onConvertProgress: (progress: number) => void,
): Promise<Blob> {
  const target = new BufferTarget();
  let conversion: Conversion | undefined;
  const abort = () => {
    if (conversion?.state === "executing") void conversion.cancel().catch(() => {});
    input.dispose();
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    conversion = await Conversion.init({
      input,
      output: new Output({ target, format: new Mp4OutputFormat() }),
      tracks: "primary",
      video: { discard: true },
    });
    signal.throwIfAborted();
    if (!conversion.isValid || !conversion.utilizedTracks.some(track => track.type === "audio")) {
      throw new Error("Audio track unavailable");
    }
    conversion.onProgress = onConvertProgress;
    await conversion.execute();
    signal.throwIfAborted();
    if (!target.buffer) throw new Error("Empty audio file");
    return new Blob([target.buffer], { type: "audio/mp4" });
  } catch (err) {
    if (signal.aborted) throw signal.reason;
    throw err;
  } finally {
    signal.removeEventListener("abort", abort);
    input.dispose();
  }
}

export async function exportAudioTrack(url: string, signal: AbortSignal, onProgress: (percent: number) => void) {
  signal.throwIfAborted();

  let lastPercent = -1;
  const emitProgress = (percent: number) => {
    const clamped = Math.max(lastPercent, Math.min(100, Math.round(percent)));
    if (clamped !== lastPercent) {
      lastPercent = clamped;
      onProgress(clamped);
    }
  };

  const resolved = await resolveBestAudioMediaPlaylist(url, signal);
  signal.throwIfAborted();

  if (resolved) {
    const parsed = parseMediaPlaylist(resolved.playlistText, resolved.playlistUrl);
    if (!parsed.hasByteRange && parsed.segments.length > 0) {
      const parallel = createParallelHlsSource(
        resolved.playlistUrl,
        resolved.playlistText,
        parsed,
        signal,
        (downloaded, total) => {
          if (total > 0) emitProgress(Math.min(95, Math.floor((downloaded / total) * 95)));
        },
      );
      try {
        const input = new Input({ source: parallel.source, formats: HLS_FORMATS });
        const blob = await convertInputToM4a(input, signal, progress => {
          emitProgress(Math.min(99, Math.floor(progress * 99)));
        });
        emitProgress(100);
        return blob;
      } catch (err) {
        // If a master playlist had an unlabeled video-only lowest variant, fall back to the full URL.
        if (resolved.fromMaster && !signal.aborted && err instanceof Error && err.message === "Audio track unavailable") {
          // Fall through to UrlSource below
        } else {
          throw err;
        }
      } finally {
        parallel.dispose();
      }
    } else {
      const fallbackUrl = resolved.playlistUrl;
      const input = new Input({
        source: new UrlSource(fallbackUrl, {
          requestInit: { credentials: "omit" },
          parallelism: 6,
          getRetryDelay: n => n < 2 ? 1 : null,
        }),
        formats: HLS_FORMATS,
      });
      try {
        const blob = await convertInputToM4a(input, signal, progress => {
          emitProgress(Math.min(99, Math.floor(progress * 99)));
        });
        emitProgress(100);
        return blob;
      } catch (err) {
        if (!resolved.fromMaster || signal.aborted || !(err instanceof Error) || err.message !== "Audio track unavailable") {
          throw err;
        }
      }
    }
  }

  const input = new Input({
    source: new UrlSource(url, {
      requestInit: { credentials: "omit" },
      parallelism: 6,
      getRetryDelay: n => n < 2 ? 1 : null,
    }),
    formats: HLS_FORMATS,
  });
  const blob = await convertInputToM4a(input, signal, progress => {
    emitProgress(Math.min(99, Math.floor(progress * 99)));
  });
  emitProgress(100);
  return blob;
}
