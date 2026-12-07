import { useEffect, useRef } from "react";

import { draftCaptionSuffix } from "./captionLanguage";

export function useDraftCaptionTrack(media: HTMLVideoElement | null, language: string, label: string, vtt: string) {
  const track = useRef<HTMLTrackElement | null>(null);
  const source = useRef("");

  useEffect(() => {
    if (!media) return;
    const el = document.createElement("track");
    el.kind = "subtitles";
    el.srclang = language;
    el.label = label + draftCaptionSuffix;
    media.append(el);
    track.current = el;
    const selectDraft = () => {
      for (const other of Array.from(media.textTracks)) {
        if (other !== el.track && (other.kind === "captions" || other.kind === "subtitles") && other.mode === "showing") other.mode = "disabled";
      }
      el.track.mode = "showing";
    };
    selectDraft();
    el.addEventListener("load", selectDraft);
    media.textTracks.addEventListener("addtrack", selectDraft);
    return () => {
      media.textTracks.removeEventListener("addtrack", selectDraft);
      el.removeEventListener("load", selectDraft);
      el.remove();
      track.current = null;
      if (source.current) URL.revokeObjectURL(source.current);
      source.current = "";
    };
  }, [media, language, label]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const timer = window.setTimeout(() => {
      const previous = source.current;
      source.current = URL.createObjectURL(new Blob([vtt || "WEBVTT\n\n"], { type: "text/vtt;charset=utf-8" }));
      el.src = source.current;
      if (previous) URL.revokeObjectURL(previous);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [media, language, label, vtt]);
}
