import DefaultThumbnail from "../../../assets/DefaultThumbnail.webp";
import { chapterImageMap, type ChapterImage } from "../playPage/playerCollection/chapterImages";
import { getVideoThumbnail, type VideoMedia } from "./videoMedia";
import { bindPagePlayerShortcuts } from "../playPage/playerCollection/pagePlayerShortcuts";
import { chapterStartSeconds } from "./chapterTime";
import { lazy, Suspense, useEffect, useRef, useState, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type MuxPlayerElement from "@mux/mux-player";
const MuxPlayer = lazy(() => import("@mux/mux-player-react"));
import { useI18n } from "~/i18n";
import { useVideoPlayback } from "../playback/useVideoPlayback";
import { PlaybackFeedback } from "../playback/playbackFeedback";
import { loadMediaTheme, styleMuxPlayerCaptions } from "../playPage/playerCollection/loadMediaTheme";

interface VideoPreviewProps {
  isVideoLoading: boolean;
  poster?: string | null;
  videoData: (VideoMedia & { id: string; duration_seconds: number; chapters?: ChapterImage[] }) | null | undefined;
  title: string;
  chapters: { timestamp: string; title: string }[];
  revision: number;
  onMediaChange?: (media: HTMLVideoElement | null) => void;
}

// Refresh only playback credentials: refetching the editor's video query would
// repopulate the form and discard unsaved changes in other sections.
export function useVideoPreviewRefresh(videoId: string | null) {
  const queryClient = useQueryClient();
  const [previewRevision, setPreviewRevision] = useState(0);
  const refreshVideoPreview = useCallback(async () => {
    if (!videoId) return;
    await queryClient.invalidateQueries({ queryKey: ["video-playback", videoId] });
    // Public playback URLs can stay identical, so explicitly recreate the player
    // to reload the HLS manifest and its subtitle tracks after every saved change.
    setPreviewRevision((revision) => revision + 1);
  }, [queryClient, videoId]);
  return { previewRevision, refreshVideoPreview };
}

function formatSecondsToTimestamp(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}


export const VideoEditorPreview = ({
  poster,
  isVideoLoading,
  videoData,
  title,
  chapters,
  revision,
  onMediaChange,
}: VideoPreviewProps) => {
  const { t } = useI18n();
  const playback = useVideoPlayback(videoData?.id, !isVideoLoading && !!videoData);
  const [isThemeReady, setIsThemeReady] = useState(false);
  const [metadataLoaded, setMetadataLoaded] = useState(false);
  const playerRef = useRef<MuxPlayerElement | null>(null);
  const posterUrl = poster ?? getVideoThumbnail(videoData);
  const loadingPoster = posterUrl ? <img className="videoLoadingPoster" src={posterUrl} alt="" /> : null;
  useEffect(() => bindPagePlayerShortcuts(() => playerRef.current), []);
  const position = useRef(0);

  useEffect(() => {
    setMetadataLoaded(false);
  }, [playback.data?.mux_playback_id, revision]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !metadataLoaded) return;

    const muxChapters = (chapters ?? [])
      .map((chapter) => ({
        startTime: chapterStartSeconds(chapter.timestamp),
        value: String(chapter.title ?? ""),
      }))
      .filter((chapter) => Number.isFinite(chapter.startTime) && chapter.value.length > 0);

    // Mux appends cues. Replace the preview track so edits and removals are reflected immediately.
    let cancelled = false;
    async function syncChapters() {
      const track = await player?.addChapters([]);
      if (cancelled || !track) return;
      for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue);
      await player?.addChapters(muxChapters);
    }
    void syncChapters().catch(() => { /* Playback is still available without chapter markers. */ });
    return () => { cancelled = true; };
  }, [chapters, metadataLoaded]);

  useEffect(() => {
    let cancelled = false;

    void loadMediaTheme().then(() => {
      if (!cancelled) {
        setIsThemeReady(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => () => onMediaChange?.(null), [onMediaChange, revision, playback.data?.stream_url]);

  if (isVideoLoading) {
    return (
      <div className="videoPreviewContainer">
        {loadingPoster || <div className="videoPreviewLoading">
          <div className="uploadSpinner" />
          <p>{t("loadingVideoPreview")}</p>
        </div>}
      </div>
    );
  }

  if (!playback.data) {
    return <div className="videoPreviewContainer">{(!playback.isError && loadingPoster) || <PlaybackFeedback error={playback.isError} retry={() => void playback.refetch()} />}</div>;
  }

  return (
    <div className="videoPreviewContainer">
      <div className="videoPreviewWrapper">
        {isThemeReady ? (
          <Suspense fallback={loadingPoster ||
            <div className="videoPreviewLoading">
              <div className="uploadSpinner" />
              <p>{t("loadingVideoPreview")}</p>
            </div>
          }>
            <MuxPlayer
              key={`${videoData?.id}:${revision}`}
              poster={posterUrl || undefined}
              startTime={position.current}
              onTimeUpdate={() => {
                if (playerRef.current) position.current = playerRef.current.currentTime;
              }}
              theme="optiflowz-theme"
              themeProps={{ chapterimages: chapterImageMap(videoData?.chapters), chapterposter: posterUrl || DefaultThumbnail,
                chapterslabel: t("chapters"), closelabel: t("close"), videotitlee: title, chapterLenght: chapters?.length || 0 }}
              src={playback.data.stream_url}
              autoPlay={false}
              playsInline
              volume={0.1}
              ref={playerRef}
              onLoadedMetadata={(event) => {
                const player = event.currentTarget as MuxPlayerElement;
                styleMuxPlayerCaptions(player);
                onMediaChange?.(player.media?.nativeEl ?? null);
                setMetadataLoaded(true);
              }}
              style={{
                width: "100%",
                aspectRatio: "16 / 9",
                borderRadius: "8px",
                overflow: "hidden",
              }}
            />
          </Suspense>
        ) : loadingPoster || (
          <div className="videoPreviewLoading">
            <div className="uploadSpinner" />
            <p>{t("loadingVideoPreview")}</p>
          </div>
        )}
      </div>
      <div className="videoPreviewInfo">
        <h3 className="videoPreviewTitle">{title || t("editorUntitledVideo")}</h3>
        {videoData?.duration_seconds && (
          <p className="videoPreviewDuration">
            {t("editorDuration", { time: formatSecondsToTimestamp(videoData.duration_seconds) })}
          </p>
        )}
      </div>
    </div>
  );
};
