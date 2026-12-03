// A track URL points to HLS, so saving the URL directly would only save a playlist.
import { BufferTarget, Conversion, HLS_FORMATS, Input, Mp4OutputFormat, Output, UrlSource } from "mediabunny";

export async function exportAudioTrack(url: string, signal: AbortSignal, onProgress: (percent: number) => void) {
  signal.throwIfAborted();
  const input = new Input({
    source: new UrlSource(url, { requestInit: { credentials: "omit" }, getRetryDelay: n => n < 2 ? 1 : null }),
    formats: HLS_FORMATS,
  });
  const target = new BufferTarget();
  let conversion: Conversion | undefined;
  const abort = () => {
    if (conversion?.state === "executing") void conversion.cancel().catch(() => {});
    input.dispose();
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    conversion = await Conversion.init({
      input, output: new Output({ target, format: new Mp4OutputFormat() }),
      tracks: "primary", video: { discard: true },
    });
    signal.throwIfAborted();
    if (!conversion.isValid || !conversion.utilizedTracks.some(track => track.type === "audio")) {
      throw new Error("Audio track unavailable");
    }
    conversion.onProgress = progress => onProgress(Math.round(progress * 100));
    await conversion.execute();
    signal.throwIfAborted();
    if (!target.buffer) throw new Error("Empty audio file");
    return new Blob([target.buffer], { type: "audio/mp4" });
  } finally {
    signal.removeEventListener("abort", abort);
    input.dispose();
  }
}
