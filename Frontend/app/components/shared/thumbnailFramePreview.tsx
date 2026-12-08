import { lazy, Suspense, useCallback, useLayoutEffect, useRef } from "react";
import type MuxVideoElement from "@mux/mux-video";
import { useVideoPlayback } from "../playback/useVideoPlayback";
import { PlaybackFeedback } from "../playback/playbackFeedback";

const MuxVideo = lazy(() => import("@mux/mux-video/react"));

// Keep one seek in flight. When it completes, skip intermediate slider values
// and decode the latest requested frame from the authorized video.
export function ThumbnailFramePreview({ videoId, time }: { videoId: string; time: number }) {
  const playback = useVideoPlayback(videoId);
  const player = useRef<HTMLVideoElement | null>(null);
  const requestedTime = useRef(time);
  const issuedTime = useRef<number | null>(null);
  const seekToSelection = useCallback(() => {
    const video = player.current;
    if (!video || video.readyState < 2 || video.seeking) return;
    const target = requestedTime.current;
    if (target === issuedTime.current) return;
    issuedTime.current = target;
    if (Math.abs(video.currentTime - target) > 0.001) video.currentTime = target;
  }, []);
  const listeners = useRef<AbortController | null>(null);
  const attachPlayer = useCallback((element: MuxVideoElement | null) => {
    listeners.current?.abort();
    player.current = null;
    const video = element?.nativeEl;
    if (!video) return;
    player.current = video;
    listeners.current = new AbortController();
    const { signal } = listeners.current;
    const resetSeek = () => { issuedTime.current = null; };
    resetSeek();
    video.addEventListener("loadstart", resetSeek, { signal });
    video.addEventListener("loadeddata", seekToSelection, { signal });
    video.addEventListener("canplay", seekToSelection, { signal });
    video.addEventListener("seeked", seekToSelection, { signal });
    seekToSelection();
  }, [seekToSelection]);
  useLayoutEffect(() => {
    requestedTime.current = time;
    seekToSelection();
  }, [time, seekToSelection]);

  const feedback = <PlaybackFeedback error={playback.isError} retry={() => void playback.refetch()} />;
  if (!playback.data) return feedback;
  return (
    <Suspense fallback={feedback}>
      <MuxVideo ref={attachPlayer} src={playback.data.stream_url} muted playsInline preload="auto"
        className="thumbnailPickerImage" style={{ width: "100%", aspectRatio: "16 / 9" }} />
    </Suspense>
  );
}
