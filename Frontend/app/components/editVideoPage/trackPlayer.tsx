import { useEffect, useRef, useState } from "react";
import MuxVideo from "@mux/mux-video/react";
import type MuxVideoElement from "@mux/mux-video";
import { MediaController, MediaControlBar, MediaPlayButton, MediaTimeDisplay, MediaTimeRange,
  MediaMuteButton, MediaVolumeRange, MediaPlaybackRateButton } from "media-chrome/react";
import { DownloadSVG } from "~/constants";
import { useI18n } from "~/i18n";
import styles from "./dubbingPanel.module.css";

export default function TrackPlayer({ src, name, duration, onPlay }: {
  src: string; name: string; duration?: number | null; onPlay: (player: MuxVideoElement) => void;
}) {
  const { t } = useI18n();
  const player = useRef<MuxVideoElement>(null);
  const operation = useRef<AbortController | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => operation.current?.abort(), []);

  async function download() {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setFailed(false);
    setPercent(0);
    try {
      const { exportAudioTrack } = await import("./downloadAudioTrack");
      const file = await exportAudioTrack(src, controller.signal, setPercent);
      controller.signal.throwIfAborted();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = (name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim() || "audio") + ".m4a";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setPercent(null);
    }
  }
  return <div className={styles.trackControls}>
    <MediaController audio defaultStreamType="on-demand" defaultDuration={duration ?? undefined}
      className={styles.audioPlayer} aria-label={name}>
      <MuxVideo ref={player} slot="media" src={src} streamType="on-demand" playsInline preload="metadata"
        onError={() => setPlaybackFailed(true)} onLoadedMetadata={() => setPlaybackFailed(false)}
        onPlay={() => { if (player.current) onPlay(player.current); }} />
      <MediaControlBar className={styles.audioBar}>
        <MediaPlayButton /><MediaTimeDisplay showDuration /><MediaTimeRange />
        <MediaMuteButton /><MediaVolumeRange /><MediaPlaybackRateButton />
      </MediaControlBar>
    </MediaController>
    <button type="button" className={styles.download} onClick={download} disabled={percent !== null}
      aria-label={t("certificateDownload") + " · " + name} title={t("certificateDownload") + " · " + name}>
      {DownloadSVG}<span>{percent === null ? t("certificateDownload") : percent + "%"}</span>
    </button>
    {playbackFailed && <small role="alert" className={styles.error}>{t("videoPlaybackUnavailable")}</small>}
    {failed && <small role="alert" className={styles.error}>{t("liveOperationFailed")}</small>}
  </div>;
}
