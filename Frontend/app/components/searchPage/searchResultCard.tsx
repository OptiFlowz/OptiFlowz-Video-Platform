import { memo, useState } from "react";
import { VideoCardLink } from "~/components/shared/videoCardLink";
import { VideoLockOverlay } from "~/components/shared/videoLockOverlay";
import { isRoleLocked, type VideoCardAccess } from "~/authorization/videoAudience";
import { formatDate, formatDuration, formatViews } from "~/functions";
import { getToken } from "~/auth/session";
import { navigateOrPromptOnAuthError, useSafeNavigate } from "~/components/authPrompt/guestLoginGate";
import { translateContentTitle, useI18n } from "~/i18n";
import { SearchIcon } from "./searchIcons";
import styles from "./searchPage.module.css";
import { useDelayedHoverPreview } from "~/components/shared/useDelayedHoverPreview";

export type SearchResult = VideoCardAccess & {
  id: string;
  kind: "video" | "playlist" | "people";
  title: string;
  href: string;
  thumbnail?: string | null;
  preview_url?: string | null;
  author?: string;
  description?: string;
  views?: number;
  date?: string;
  duration?: number;
  progress?: number;
  videoCount?: number;
};

function SearchResultCard({ result }: { result: SearchResult }) {
  const { t } = useI18n();
  const navigate = useSafeNavigate();
  const { isActive: previewActive, requested: previewRequested, start: startPreview, cancel: cancelPreview } = useDelayedHoverPreview();
  const [imageFailed, setImageFailed] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [loadedPreview, setLoadedPreview] = useState<string>();
  const locked = result.kind === "video" && isRoleLocked(result);
  const preview = result.kind === "video" && !locked && !previewFailed ? result.preview_url : undefined;
  const title = result.kind === "people" ? result.title : translateContentTitle(result.title);
  const label = t(result.kind === "video" ? "adminTableVideo" : result.kind === "playlist" ? "playlistLabel" : "contributorLabel");
  const action = t(result.kind === "video" ? "searchWatchVideo" : result.kind === "playlist" ? "searchViewPlaylist" : "searchViewVideos");
  const hasDate = result.date && Number.isFinite(new Date(result.date).getTime());

  return (
    <VideoCardLink locked={locked}
      to={result.href}
      className={`${styles.card} ${result.kind === "people" ? styles.personCard : ""}`}
      onClick={event => {
        if (result.kind === "video" && !locked && !getToken() && result.id) {
          event.preventDefault();
          void navigateOrPromptOnAuthError({
            apiRoute: `api/videos/${encodeURIComponent(result.id)}`,
            targetHref: result.href,
            navigate,
          });
        }
      }}
      onMouseEnter={startPreview}
      onFocus={startPreview}
      onBlur={cancelPreview}
      onMouseLeave={cancelPreview}
    >
      <div className={`${styles.thumbnail} ${result.kind === "people" ? styles.portrait : ""}`} data-locked-banner={locked || undefined}>
        {locked && <VideoLockOverlay />}
        {result.thumbnail && !imageFailed ? (
          <img
            src={result.thumbnail}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImageFailed(true)}
          />
        ) : <span className={styles.thumbnailFallback}><SearchIcon name={result.kind} /></span>}
        {previewRequested && preview && <img
          className={`${styles.previewImage} ${previewActive && loadedPreview === preview ? styles.previewImageVisible : ""}`}
          src={preview}
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          onLoad={() => setLoadedPreview(preview)}
          onError={() => setPreviewFailed(true)}
        />}
        {result.kind === "video" && !locked && result.duration != null ? <span className={styles.mediaBadge}>{formatDuration(result.duration)}</span> : null}
        {result.kind === "playlist" ? <span className={styles.mediaBadge}><SearchIcon name="playlist" />{result.videoCount ?? 0}</span> : null}
        {result.kind === "video" && (result.progress ?? 0) > 0 ? (
          <span className={styles.progress}><span style={{ width: `${Math.min(100, Math.max(0, result.progress ?? 0))}%` }} /></span>
        ) : null}
        {result.kind === "video" && !locked ? <span className={styles.playOverlay}><SearchIcon name="video" /></span> : null}
      </div>
      <div className={styles.cardBody}>
        <span className={styles.kind}>{label}</span>
        <h3 title={title}>{title}</h3>
        {result.author ? <p className={styles.author}>{result.author}</p> : null}
        {result.description ? <p className={styles.description}>{result.description}</p> : null}
        <div className={styles.metadata}>
          {result.views != null ? <span>{formatViews(result.views)}</span> : null}
          {hasDate ? <span>{formatDate(result.date!)}</span> : null}
          {result.kind !== "video" ? <span>{t("videosLabel", { count: Number(result.videoCount ?? 0) })}</span> : null}
        </div>
      </div>
      {!locked && <span className={styles.cardAction} aria-hidden="true"><span>{action}</span><SearchIcon name="arrow" /></span>}
    </VideoCardLink>
  );
}

export default memo(SearchResultCard);
