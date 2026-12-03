import type { ReactNode } from "react";
import { MediaController, MediaControlBar, MediaPlayButton, MediaTimeDisplay, MediaTimeRange,
  MediaMuteButton, MediaVolumeRange, MediaPlaybackRateButton } from "media-chrome/react";
import styles from "./dubbingPanel.module.css";

export function AudioPlayerControls({ name, duration, children }: { name: string; duration?: number | null; children: ReactNode }) {
  return (
    <MediaController audio defaultStreamType="on-demand" defaultDuration={duration ?? undefined}
      className={styles.audioPlayer} aria-label={name}>
      {children}
      <MediaControlBar className={styles.audioBar}>
        <MediaPlayButton /><MediaTimeDisplay showDuration /><MediaTimeRange />
        <MediaMuteButton /><MediaVolumeRange /><MediaPlaybackRateButton />
      </MediaControlBar>
    </MediaController>
  );
}
