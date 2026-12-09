import RowActionSheet from "~/components/library/rowActionSheet";
import { RowVisibilityPopover, type VisibilityValue } from "~/components/library/rowVisibilityPopover";
import { usePopupPresence } from "~/hooks/usePopupPresence";
import { getVideoThumbnail } from "~/components/shared/videoMedia";
import { useAuthorization } from "~/authorization/authorization";
import { P } from "~/authorization/permissions";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { createPortal } from "react-dom";
import {
  AnalyticsSVG,
  DeleteSVG,
  EditSVG,
  PermissionEyeSVG,
  ThreeDotMenuSVG,
} from "~/constants";
import {
  formatDate,
  formatDescription,
  formatDuration,
  formatViews,
  getToken,
} from "~/functions";
import type { fetchVideo, VideoT } from "~/types";
import { ConfirmDialog } from "~/components/confirmPopup/confirmDialog";
import { useConfirm } from "~/components/confirmPopup/useConfirm";
import { fetchFn } from "~/API";
import { useI18n } from "~/i18n";
import styles from "./videoRow.module.css";

function VideoRow({
  video,
  isSelected,
  onToggleSelect,
}: {
  video: VideoT;
  isSelected: boolean;
  onToggleSelect: (video: VideoT, checked: boolean) => void;
}) {
  const { t, locale } = useI18n();
  const [now, setNow] = useState(Date.now);
  const publishedAt = Date.parse(video.published_at);
  const isScheduled = Number.isFinite(publishedAt) && publishedAt > now;
  const publicationDate = isScheduled
    ? new Intl.DateTimeFormat(locale === "sr" ? "sr-Latn" : locale, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      }).format(publishedAt)
    : "";

  useEffect(() => {
    if (!Number.isFinite(publishedAt) || publishedAt <= Date.now()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const updatePublicationStatus = () => {
      clearTimeout(timer);
      const currentTime = Date.now();
      setNow(currentTime);
      if (publishedAt > currentTime) {
        timer = setTimeout(
          updatePublicationStatus,
          Math.min(publishedAt - currentTime + 1, 2_147_483_647),
        );
      }
    };
    updatePublicationStatus();
    window.addEventListener("focus", updatePublicationStatus);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", updatePublicationStatus);
    };
  }, [publishedAt]);

  const { canAny } = useAuthorization();
  const canDelete = canAny([P.videosDeleteOwn, P.videosDeleteAny]);
  const canReadAnalytics = canAny([P.videoAnalyticsOwn, P.videoAnalyticsAny]);
  const [isHidden, setIsHidden] = useState(false);
  const { confirm, dialogProps } = useConfirm();
  const queryClient = useQueryClient();

  const myHeaders = useRef(new Headers());

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuPresence = usePopupPresence(mobileMenuOpen);

  useLayoutEffect(() => {
    const userToken = getToken();
    if (!userToken || myHeaders.current.has("Authorization")) return;

    myHeaders.current.append("Content-Type", "application/json");
    myHeaders.current.append("Authorization", `Bearer ${userToken}`);
  }, []);

  const saveVisibility = useCallback(async (nextVisibility: VisibilityValue) => {
    await fetchFn<fetchVideo>({
      route: `api/video-moderation/video-details/${video.id}`,
      options: {
        method: "PATCH",
        headers: myHeaders.current,
        body: JSON.stringify({
          visibility: nextVisibility,
        }),
      },
    });

    queryClient.setQueriesData<fetchVideo>(
      { queryKey: ["my-videos"] },
      (old) => {
        if (!old) return old;

        return {
          ...old,
          videos: old.videos.map((item) =>
            item.id === video.id
              ? { ...item, visibility: nextVisibility }
              : item
          ),
        };
      }
    );
  }, [video.id, queryClient]);

  const handleDelete = async () => {
    if (!canDelete) return;
    setMobileMenuOpen(false);

    const ok = await confirm({
      title: `Delete video "${video?.title}"?`,
      message: "This action cannot be undone.",
      yesText: t("adminDelete"),
      noText: t("adminCancel"),
    });

    if (!ok) return;
    const res = await fetchFn<any>({
      route: `api/video-moderation/video/${video.id}`,
      options: {
        method: "DELETE",
        headers: myHeaders.current
      },
    });
    if (res?.success) {
      onToggleSelect(video, false);
      setIsHidden(true);
    }
  };

  const handleWatch = () => {
    setMobileMenuOpen(false);
    window.location.href = `/video/${video?.id}`;
  };

  const handleEdit = () => {
    setMobileMenuOpen(false);
    window.location.href = `/edit?video=${video?.id}`;
  };

  const handleAnalytics = () => {
    if (!canReadAnalytics) return;
    setMobileMenuOpen(false);
    window.location.href = `/video-analytics?video=${video?.id}`;
  };

  if (isHidden) return null;

  return (
    <tr key={video?.id}>
      <td>
        <span>
          <input
            checked={isSelected}
            onChange={(e) => onToggleSelect(video, e.target.checked)}
            className="appearance-none rounded-lg! p-3! border! border-(--border1)! cursor-pointer bg-(--background2) checked:bg-(--accentOrange)! transition-colors relative
                        checked:after:content-['✓'] checked:after:absolute checked:after:text-(--text1) checked:after:text-sm checked:after:left-1/2 checked:after:top-1/2 checked:after:-translate-x-1/2 checked:after:-translate-y-1/2"
            type="checkbox"
          />
          <span className="videoInfo">
            <div className="relative">
              <img src={getVideoThumbnail(video)} alt={t("thumbnail")} loading="lazy" decoding="async" />
              <p className="duration">
                {formatDuration(video?.duration_seconds)}
              </p>
            </div>
            <span className="flex flex-col gap-0.5 rounded-none!">
              <h3>{video?.title}</h3>
              <h5 className="line-clamp-1 font-light!">
                {formatDescription(video?.description || t("adminNoDescription"))}
              </h5>
              {isScheduled && (
                <div className={styles.publication}>
                  <span className={styles.scheduled}>{t("videoScheduled")}</span>
                  <time dateTime={new Date(publishedAt).toISOString()}>
                    {publicationDate}
                  </time>
                </div>
              )}
              <div className="videoActions">
                <Link
                  to={`/video/${video?.id}`}
                  title={t("adminWatchVideo")}
                >
                  {PermissionEyeSVG}
                </Link>
                <Link to={`/edit?video=${video?.id}`} title={t("adminEditVideo")}>{EditSVG}</Link>
                {canReadAnalytics && <Link to={`/video-analytics?video=${video?.id}`} title={t("adminVideoAnalytics")}>
                  {AnalyticsSVG}
                </Link>}
                {canDelete && <button onClick={handleDelete} title={t("adminDeleteVideo")}>
                  {DeleteSVG}
                </button>}
              </div>
            </span>
            <button
              type="button"
              className="mobileOptionsButton"
              aria-label={`${t("adminTableActions")}: ${video.title}`}
              aria-haspopup="dialog"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
            >
              {ThreeDotMenuSVG}
            </button>
          </span>
        </span>
        <ConfirmDialog {...dialogProps} />

        {/* Mobile Options Bottom Sheet */}
        {mobileMenuPresence.mounted &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className={`fixed inset-0 z-100 flex items-end justify-center popupMotionLayer ${mobileMenuPresence.visible ? "isOpen" : ""}`} inert={!mobileMenuOpen}
              onClick={() => setMobileMenuOpen(false)}
            >
              <div className="absolute inset-0 bg-(--seethroughtBlack)" />

              <RowActionSheet
                label={`${t("adminTableActions")}: ${video.title}`}
                open={mobileMenuOpen}
                visible={mobileMenuPresence.visible}
                onClose={() => setMobileMenuOpen(false)}
              >
                <div className="flex items-center gap-3 px-4 pb-3 border-b border-(--border1)">
                  <img
                    src={getVideoThumbnail(video)}
                    alt={t("thumbnail")}
                    className="h-12 w-20 rounded-lg object-cover"
                  />
                  <p className="text-sm font-medium line-clamp-2 flex-1">
                    {video?.title}
                  </p>
                </div>

                <div className="flex flex-col py-2">
                  <button
                    onClick={handleWatch}
                    className="flex items-center gap-4 px-4 py-3 text-left hover:bg-(--background2) active:bg-(--background3) transition-colors cursor-pointer"
                  >
                    <span className="w-6 h-6 flex items-center justify-center playSvg [&>svg]:size-5">
                      {PermissionEyeSVG}
                    </span>
                  <span>{t("adminWatchVideo")}</span>
                  </button>

                  <button
                    onClick={handleEdit}
                    className="flex items-center gap-4 px-4 py-3 text-left hover:bg-(--background2) active:bg-(--background3) transition-colors cursor-pointer"
                  >
                    <span className="w-6 h-6 flex items-center justify-center">
                      {EditSVG}
                    </span>
                  <span>{t("adminEditVideo")}</span>
                  </button>

                  {canReadAnalytics && <button
                    onClick={handleAnalytics}
                    className="flex items-center gap-4 px-4 py-3 text-left hover:bg-(--background2) active:bg-(--background3) transition-colors cursor-pointer"
                  >
                    <span className="w-6 h-6 flex items-center justify-center">
                      {AnalyticsSVG}
                    </span>
                    <span>{t("adminVideoAnalytics")}</span>
                  </button>}

                  {canDelete && <button
                    onClick={handleDelete}
                    className="flex items-center gap-4 px-4 py-3 text-left hover:bg-(--background2) active:bg-(--background3) transition-colors cursor-pointer"
                  >
                    <span className="w-6 h-6 flex items-center justify-center">
                      {DeleteSVG}
                    </span>
                  <span>{t("adminDeleteVideo")}</span>
                  </button>}
                </div>

                <div className="px-4 pb-4 pt-2">
                  <button
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full rounded-full border border-(--border1) bg-(--background2) py-3 font-medium hover:bg-(--background3) transition-colors cursor-pointer"
                  >
                  {t("adminCancel")}
                  </button>
                </div>
              </RowActionSheet>
            </div>,
            document.body
          )}
      </td>

      <td>
        <RowVisibilityPopover
          id={video.id}
          value={video?.visibility === "public" ? "public" : "private"}
          onSave={saveVisibility}
        />
      </td>

      <td>
        <p>{formatDate(video?.created_at)}</p>
      </td>

      <td>
        <p>{formatViews(video?.view_count)}</p>
      </td>

      <td>
        <p>{video?.comment_count || 0}</p>
      </td>

      <td>
        <p>{video?.like_count}</p>
        <p>
          {`${
            video?.like_count > 0
              ? (
                  (video?.like_count /
                    (video?.like_count + video?.dislike_count)) *
                  100
                ).toFixed(0)
              : 0
          }%`}
        </p>
      </td>
    </tr>
  );
}

export default memo(VideoRow);
