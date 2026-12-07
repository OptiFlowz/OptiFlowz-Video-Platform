import DefaultThumbnail from '../../../../assets/DefaultThumbnail.webp';
import { useI18n } from "~/i18n";
import { getVideoThumbnail } from "~/components/shared/videoMedia";
import { isRoleLocked } from "~/authorization/videoAudience";
import { memo, useState } from "react";
import { VideoCardLink } from "~/components/shared/videoCardLink";
import { VideoLockOverlay } from "~/components/shared/videoLockOverlay";
import { formatDate, formatDuration, formatViews } from "~/functions";
import { getToken } from "~/auth/session";
import { navigateOrPromptOnAuthError, useSafeNavigate } from "~/components/authPrompt/guestLoginGate";
import type { PlaylistVideoT, SimilarVideoT } from "~/types";
import { useDelayedHoverPreview } from "~/components/shared/useDelayedHoverPreview";

type PlayCardVideoT = SimilarVideoT | PlaylistVideoT;

function PlayCard({props, playedVideoId, playlistId, nextVideo} : {props: PlayCardVideoT, playedVideoId: string, playlistId: string, nextVideo?: PlayCardVideoT}){

    const { t } = useI18n();
    const navigate = useSafeNavigate();

    const viewsLabel = formatViews(props?.view_count);
    const dateLabel = formatDate(props?.created_at);
    const newThumbnailUrl = getVideoThumbnail(props) || DefaultThumbnail;
    const locked = isRoleLocked(props);
    const animGifUrl = locked ? undefined : props.preview_url;
    const isWatched = (props?.percentage_watched ?? 0) >= 5 && props?.progress_seconds;

    const { isActive: previewActive, requested: previewRequested, start: startPreview, cancel: cancelPreview } = useDelayedHoverPreview();
    const [loadedPreview, setLoadedPreview] = useState<string>();
    const showPreview = previewActive && !!animGifUrl && loadedPreview === animGifUrl;

    const params = new URLSearchParams();
    if (playlistId) {
        params.set("p", playlistId);
    }
    const videoHref = `/video/${props?.id}${params.toString() ? `?${params.toString()}` : ""}`;

    return (
        <VideoCardLink
            locked={locked}
            data-playing-label={t("playing")}
            to={videoHref}
            className={`${props?.id == playedVideoId ? "active" : props?.id == nextVideo?.id ? "nextVideo" : ""} playCard flex gap-4 items-center rounded-xl transition-all hover:cursor-pointer`}
            onClick={event => {
                if (!locked && !getToken() && props?.id) {
                    event.preventDefault();
                    void navigateOrPromptOnAuthError({
                        apiRoute: `api/videos/${encodeURIComponent(props.id)}`,
                        targetHref: videoHref,
                        navigate,
                    });
                }
            }}
            onMouseEnter={() => { if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) startPreview(); }}
            onMouseLeave={cancelPreview}
        >
            <span className="banner relative w-[50%]" data-locked-banner={locked || undefined}>
                {locked && <VideoLockOverlay />}
                {previewRequested && animGifUrl && <img className={previewActive ? "z-[-1] absolute top-0 left-0" : "z-0 absolute top-0 left-0 opacity-0"} src={animGifUrl} alt={t("thumbnailPreview")} loading="eager" decoding="async" onLoad={() => setLoadedPreview(animGifUrl)} onError={() => setLoadedPreview(undefined)} />}
                <img loading="lazy" decoding="async" className={showPreview ? "z-0 relative opacity-0" : "z-1 relative opacity-100"} src={newThumbnailUrl} alt={t("thumbnail")} />

                {!locked && <p className={"absolute bottom-1.75 right-1.75 z-2" + (isWatched ? " watched" : "")}>{formatDuration(props?.duration_seconds)}</p>}

                {isWatched ? <span className="bottomShadow z-2"></span> : ""}

                {isWatched ? <span className="progressWrapper z-2">
                    <span style={{ width: `${(props?.progress_seconds / props?.duration_seconds) * 100}%` }}></span>
                </span> : ""}
            </span>

            <span className="info flex flex-col gap-1">
                <h2 title={props?.title}>{props?.title}</h2>

                <p className="author weakText">{props?.people.map(person => person.name).join(", ") || props?.uploader_name || t("unknownSpeakers")}</p>
            
                <span className="playCardMetadata">
                    <p title={viewsLabel}><b>{viewsLabel}</b></p>
                    <p className="weakText" title={dateLabel}>{dateLabel}</p>
                </span>
            </span>
        </VideoCardLink>
    );
}

export default memo(PlayCard);
