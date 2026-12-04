import { useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { fetchFn } from "~/API";
import { useAuthorization } from "~/authorization/authorization";
import { P } from "~/authorization/permissions";
import { ConfirmDialog } from "~/components/confirmPopup/confirmDialog";
import { useConfirm } from "~/components/confirmPopup/useConfirm";
import { DeleteSVG } from "~/constants";
import { getToken } from "~/functions";
import { useI18n } from "~/i18n";
import styles from "./editorHeader.module.css";

type Props = {
  kind: "video" | "playlist" | "live" | "collection";
  id: string;
  resourceTitle: string;
  heading: string;
  children?: ReactNode;
  disabled?: boolean;
  ownerId?: string;
  disabledReason?: string;
};

export function EditorHeader({ kind, id, resourceTitle, heading, children, disabled, ownerId, disabledReason }: Props) {
  const { t } = useI18n();
  const { canAny, canOwn } = useAuthorization();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { confirm, dialogProps } = useConfirm();
  const pending = useRef(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState(false);
  const isCollection = kind === "collection";
  const isLive = kind === "live";
  const isVideo = kind !== "playlist";
  const canDelete = isCollection ? !!id && canOwn(P.collectionsDeleteOwn, P.collectionsDeleteAny, ownerId) : isLive ? !!id && canOwn(P.liveDeleteOwn, P.liveDeleteAny, ownerId) : canAny(isVideo
    ? [P.videosDeleteOwn, P.videosDeleteAny]
    : [P.playlistsDeleteOwn, P.playlistsDeleteAny]);
  const listKey = isCollection ? "collections" : isLive ? "livestreams" : isVideo ? "my-videos" : "my-playlists";

  const handleDelete = async () => {
    if (!canDelete || disabled || pending.current) return;
    pending.current = true;
    try {
      const confirmed = await confirm({
        title: isCollection ? t("collectionDeleteTitle", { title: resourceTitle }) : isLive ? `${t('liveDelete')}: ${resourceTitle}` : t(isVideo ? "adminDeleteVideoTitle" : "adminDeletePlaylistTitle", { title: resourceTitle }),
        message: t(isCollection ? "collectionDeleteHelp" : isLive ? "liveDeleteWithRecordings" : "adminActionCannotBeUndone"),
        yesText: t("adminDelete"),
        noText: t("adminCancel"),
      });
      if (!confirmed) return;

      setIsDeleting(true);
      setError(false);
      const token = getToken();
      if (!token) throw new Error("Missing authentication");
      const response = await fetchFn<{ success?: boolean; deleted?: boolean }>({
        route: isCollection ? `api/collections/${encodeURIComponent(id)}` : isLive ? `api/live-streams/${id}` : isVideo
          ? `api/video-moderation/video/${id}`
          : `api/playlists-moderation/playlist/${id}`,
        options: {
          method: "DELETE",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        },
      });
      if (!(isCollection ? response?.deleted : response?.success)) throw new Error("Deletion failed");

      void Promise.all((isLive ? ['livestreams', 'live-cards', 'live-details', 'live-playback', 'my-videos', 'video'] : [listKey]).map(key => queryClient.invalidateQueries({ queryKey: [key] })));
      navigate(isCollection ? '/my-collections' : isLive ? '/my-livestreams' : `/${listKey}`, { replace: true });
    } catch {
      setError(true);
    } finally {
      pending.current = false;
      setIsDeleting(false);
    }
  };

  return (
    <>
      <div className={styles.header}>
        <h1>{heading}</h1>
        {canDelete && (
          <button
            type="button"
            className={`editorAction ${styles.deleteButton}`}
            onClick={handleDelete}
            disabled={disabled || isDeleting || dialogProps.open}
            title={disabled ? disabledReason : undefined}
            aria-busy={isDeleting}
          >
            {DeleteSVG}
            {t(isDeleting ? "deleting" : isCollection ? "collectionDelete" : isLive ? "liveDelete" : isVideo ? "adminDeleteVideo" : "adminDeletePlaylist")}
          </button>
        )}
      </div>
      {children && <p className="mt-1 mb-3 links">{children}</p>}
      {error && <div className="errorBanner" role="alert"><p>{t("somethingWentWrong")}</p></div>}
      <ConfirmDialog {...dialogProps} />
    </>
  );
}
