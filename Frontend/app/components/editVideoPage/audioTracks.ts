import { fetchFn } from "~/API";
import { uploadFileToMux } from "../uploadPage/uploadFileToMux";

export type AudioTrack = {
  id: string; name: string | null; language_code: string | null; primary: boolean;
  duration?: number | null; can_delete: boolean; status: string | null; audio_url: string | null;
};
export type AudioTrackList = { mux_status: string | null; mux_asset_id: string | null; tracks: AudioTrack[] };

export const audioFormats: Record<string, string> = {
  mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav",
  ogg: "audio/ogg", flac: "audio/flac", webm: "audio/webm",
};
export function audioType(file: File) {
  const type = file.type.toLowerCase().split(";")[0];
  if ([...Object.values(audioFormats), "audio/mp3", "audio/x-m4a", "audio/m4a", "audio/x-aac", "audio/wave", "audio/x-wav", "audio/x-flac"].includes(type)) return type;
  const ext = file.name.match(/\.([^.]+)$/)?.[1].toLowerCase();
  if (ext && Object.hasOwn(audioFormats, ext) && (!type || type === "application/octet-stream" || (ext === "ogg" && type === "application/ogg"))) {
    return audioFormats[ext];
  }
  return undefined;
}
export function validAudioFile(file: File) {
  return !!audioType(file) && file.size > 0 && file.size <= 500 * 1024 * 1024;
}

export function audioTracksApi(videoId: string, token: string) {
  const route = `api/video-moderation/${encodeURIComponent(videoId)}/audio-tracks`;
  const headers = { Authorization: `Bearer ${token}` };
  function post<T>(path: string, body: object, signal: AbortSignal) {
    return fetchFn<T>({ route: route + path, options: {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" }, signal, body: JSON.stringify(body),
    } });
  }
  return {
    list: (signal: AbortSignal) => fetchFn<AudioTrackList>({ route, options: { headers, signal, cache: "no-store" } }),
    update: (trackId: string, changes: { name?: string; language_code?: string }, signal: AbortSignal) =>
      fetchFn<{ track: AudioTrack }>({ route: route + "/" + encodeURIComponent(trackId), options: {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, signal, body: JSON.stringify(changes),
      } }),
    remove: (track: AudioTrack, signal: AbortSignal) => {
      if (track.primary || !track.can_delete) throw new Error("This audio track cannot be removed.");
      return fetchFn({ route: route + "/" + encodeURIComponent(track.id), options: { method: "DELETE", headers, signal } });
    },
    async add(file: File, language: string, name: string, signal: AbortSignal, progress: (percent: number) => void) {
      if (!validAudioFile(file)) throw new Error("Unsupported audio file");
      const upload = await post<{ upload_url: string; upload_key: string; content_type: string }>("/upload-url",
        { content_type: audioType(file), size: file.size }, signal);
      signal.throwIfAborted();
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      signal.addEventListener("abort", abort, { once: true });
      try {
        await uploadFileToMux(upload.upload_url, file, xhr, progress, upload.content_type);
      } finally {
        signal.removeEventListener("abort", abort);
      }
      signal.throwIfAborted();
      return post<{ track: AudioTrack }>("", {
        upload_key: upload.upload_key, language_code: language, ...(name.trim() && { name: name.trim() }),
      }, signal);
    },
  };
}
