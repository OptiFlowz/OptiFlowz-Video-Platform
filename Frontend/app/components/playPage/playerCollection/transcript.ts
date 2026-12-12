import { useEffect, useState } from "react";
import type MuxPlayerElement from "@mux/mux-player";

export const TRANSCRIPT_EVENT = "player:transcript";
export const TRANSCRIPT_REQUEST_EVENT = "player:transcript-request";

export type TranscriptCue = {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
};

export type TranscriptEventDetail = {
  videoId?: string;
  cues: TranscriptCue[];
  hasTrack: boolean;
  language: string;
};

function parseVttTimestamp(value: string) {
  const parts = value.trim().replace(",", ".").split(":").map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return Number.NaN;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] ?? Number.NaN;
}

function cleanVttText(value: string) {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function parseVttTranscript(vtt: string): TranscriptCue[] {
  return vtt
    .replace(/^\uFEFF/, "")
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .flatMap((block, blockIndex) => {
      const lines = block.split("\n").map((line) => line.trim());
      const timingIndex = lines.findIndex((line) => line.includes("-->"));
      if (timingIndex < 0) return [];

      const timing = lines[timingIndex].match(
        /((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d+)?)\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d+)?)/,
      );
      if (!timing) return [];

      const startTime = parseVttTimestamp(timing[1]);
      const endTime = parseVttTimestamp(timing[2]);
      const text = cleanVttText(lines.slice(timingIndex + 1).join(" "));
      if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || !text) return [];

      return [{ id: `vtt-${startTime}-${endTime}-${blockIndex}`, startTime, endTime, text }];
    });
}

// Tracks can be requested repeatedly. Keep the parsed text only as long as
// the browser retains the cue, and refresh it if the source changes.
const cueTexts = new WeakMap<VTTCue, { source: string; text: string }>();

function getCueText(cue: TextTrackCue) {
  if (typeof VTTCue !== "undefined" && cue instanceof VTTCue) {
    const cached = cueTexts.get(cue);
    if (cached && cached.source === cue.text) return cached.text;
    const text = cue.getCueAsHTML().textContent?.replace(/\s+/g, " ").trim() ?? "";
    cueTexts.set(cue, { source: cue.text, text });
    return text;
  }

  return cleanVttText((cue as TextTrackCue & { text?: string }).text ?? "");
}

function captionTracks(video: HTMLVideoElement) {
  return Array.from(video.textTracks).filter(
    track => track.kind === "captions" || track.kind === "subtitles",
  );
}

export function readPlayerTranscript(player: MuxPlayerElement | null): TranscriptEventDetail {
  const video = player?.media?.nativeEl;
  const tracks = video ? captionTracks(video) : [];
  const selectedTrack =
    tracks.find((track) => track.mode === "showing") ??
    tracks.find((track) => track.mode === "hidden") ??
    tracks.find((track) => (track.cues?.length ?? 0) > 0) ??
    tracks[0];

  const cues = Array.from(selectedTrack?.cues ?? [])
    .map((cue, index) => ({
      id: `${cue.startTime}-${cue.endTime}-${index}`,
      startTime: cue.startTime,
      endTime: cue.endTime,
      text: getCueText(cue),
    }))
    .filter((cue) => cue.text.length > 0);

  return {
    cues,
    hasTrack: tracks.length > 0,
    language: selectedTrack?.language ?? "",
  };
}

export function publishPlayerTranscript(player: MuxPlayerElement | null, videoId: string) {
  window.dispatchEvent(new CustomEvent<TranscriptEventDetail>(TRANSCRIPT_EVENT, {
    detail: { ...readPlayerTranscript(player), videoId },
  }));
}

export function watchPlayerTranscript(player: MuxPlayerElement, videoId: string) {
  const video = player.media?.nativeEl;
  if (!video) return;

  let tracked: TextTrack[] = [];
  let signature = "";
  const publish = () => publishPlayerTranscript(player, videoId);

  // A cuechange normally means playback crossed a boundary, not that
  // the transcript changed. Rebuild only when the track list or cues change.
  const onCueChange = () => {
    const next = tracked.map(track => `${track.language}:${track.mode}:${track.cues?.length ?? -1}`).join("|");
    if (next === signature) return;
    signature = next;
    publish();
  };
  const syncTracks = () => {
    const next = captionTracks(video);
    for (const track of tracked) {
      if (!next.includes(track)) track.removeEventListener("cuechange", onCueChange);
    }
    for (const track of next) {
      if (!tracked.includes(track)) track.addEventListener("cuechange", onCueChange);
    }
    if (next.some((track, i) => track !== tracked[i])) signature = "";
    tracked = next;
    onCueChange();
    return tracked.some(track => track.cues?.length);
  };

  const events = ["addtrack", "removetrack", "change"];
  window.addEventListener(TRANSCRIPT_REQUEST_EVENT, publish);
  events.forEach(event => video.textTracks.addEventListener(event, syncTracks));

  // Some browsers load cues without emitting a track event.
  let timer: number | undefined;
  if (!syncTracks()) {
    let attempts = 0;
    timer = window.setInterval(() => {
      if (syncTracks() || ++attempts >= 20) window.clearInterval(timer);
    }, 500);
  }
  return () => {
    window.clearInterval(timer);
    window.removeEventListener(TRANSCRIPT_REQUEST_EVENT, publish);
    events.forEach(event => video.textTracks.removeEventListener(event, syncTracks));
    tracked.forEach(track => track.removeEventListener("cuechange", onCueChange));
  };
}

// Both entry points follow the active player's tracks, including tracks loaded later.
export function useTranscriptAvailable(videoId?: string) {
  const [availability, setAvailability] = useState<{ videoId: string; available: boolean } | null>(null);
  useEffect(() => {
    if (!videoId) return;
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<TranscriptEventDetail>).detail;
      if (detail?.videoId !== videoId) return;
      const available = detail.hasTrack || detail.cues.length > 0;
      setAvailability(previous => previous?.videoId === videoId && previous.available === available
        ? previous : { videoId, available });
    };
    window.addEventListener(TRANSCRIPT_EVENT, receive);
    window.dispatchEvent(new Event(TRANSCRIPT_REQUEST_EVENT));
    return () => window.removeEventListener(TRANSCRIPT_EVENT, receive);
  }, [videoId]);
  return availability !== null && availability.videoId === videoId && availability.available;
}
