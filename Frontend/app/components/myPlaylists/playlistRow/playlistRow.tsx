import RowActionSheet from "~/components/library/rowActionSheet";
import { RowVisibilityPopover, type VisibilityValue } from "~/components/library/rowVisibilityPopover";
import { usePopupPresence } from "~/hooks/usePopupPresence";
import { useAuthorization } from "~/authorization/authorization";
import { P } from "~/authorization/permissions";
import {
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { createPortal } from "react-dom";
import DefaultThumbnail from "../../../../assets/DefaultThumbnail.webp";
import {
  DeleteSVG,
  EditSVG,
  PermissionEyeSVG,
  ThreeDotMenuSVG,
} from "~/constants";
import {
  formatDate,
  formatDescription,
  formatViews,
  getToken,
} from "~/functions";
import type { FetchMyPlaylistsT, MyPlaylistT } from "~/types";
import { fetchFn } from "~/API";
import { ConfirmDialog } from "~/components/confirmPopup/confirmDialog";
import { useConfirm } from "~/components/confirmPopup/useConfirm";
import { useI18n } from "~/i18n";

function PlaylistRow({
  props,
  isSelected,
  setSelectedPlaylists,
}: {
  props: MyPlaylistT;
  isSelected: boolean;
  setSelectedPlaylists: Dispatch<SetStateAction<MyPlaylistT[]>>;
}) {
  const { t } = useI18n();
  const { canAny } = useAuthorization();
  const canDelete = canAny([P.playlistsDeleteOwn, P.playlistsDeleteAny]);
  const [isHidden, setIsHidden] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuPresence = usePopupPresence(mobileMenuOpen);
  const myHeaders = useRef(new Headers());
  const queryClient = useQueryClient();
  const { confirm, dialogProps } = useConfirm();

  useLayoutEffect(() => {
    const userToken = getToken();
    if (!userToken || myHeaders.current.has("Authorization")) return;

    myHeaders.current.append("Content-Type", "application/json");
    myHeaders.current.append("Authorization", `Bearer ${userToken}`);
  }, []);

  const saveVisibility = useCallback(async (nextVisibility: VisibilityValue) => {
    await fetchFn<{ success: boolean }>({
      route: `api/playlists-moderation/playlist-details/${props.id}`,
      options: {
        method: "PATCH",
        headers: myHeaders.current,
        body: JSON.stringify({
          status: nextVisibility,
        }),
      },
    });

    queryClient.setQueriesData<FetchMyPlaylistsT>(
      { queryKey: ["my-playlists"] },
      (old) => {
        if (!old) return old;

        return {
          ...old,
          playlists: old.playlists.map((playlist) =>
            playlist.id === props.id
              ? { ...playlist, status: nextVisibility }
              : playlist
          ),
        };
      }
    );
  }, [props.id, queryClient]);

  const handleDelete = async () => {
    if (!canDelete) return;
    setMobileMenuOpen(false);

    const ok = await confirm({
      title: t("adminDeletePlaylistTitle", { title: props?.title ?? "" }),
      message: t("adminActionCannotBeUndone"),
      yesText: t("adminDelete"),
      noText: t("adminCancel"),
    });

    if (!ok) return;

    const response = await fetchFn<{ success: boolean }>({
      route: `api/playlists-moderation/playlist/${props.id}`,
      options: {
        method: "DELETE",
        headers: myHeaders.current,
      },
    });

    if (!response?.success) return;

    setSelectedPlaylists((prev) =>
      prev.filter((playlist) => playlist.id !== props.id)
    );

    queryClient.setQueriesData<FetchMyPlaylistsT>(
      { queryKey: ["my-playlists"] },
      (old) => {
        if (!old) return old;

        return {
          ...old,
          playlists: old.playlists.filter((playlist) => playlist.id !== props.id),
          total: Math.max(0, old.total - 1),
          total_pages: Math.max(1, Math.ceil(Math.max(0, old.total - 1) / old.limit)),
        };
      }
    );

    setIsHidden(true);
  };

  const handleOpenPlaylist = () => {
    setMobileMenuOpen(false);
    window.location.href = `/playlist/${props?.id}`;
  };

  const handleEditPlaylist = () => {
    setMobileMenuOpen(false);
    window.location.href = `/edit-playlist?playlist=${props?.id}&status=${props?.status}`;
  };

  if (isHidden) return null;

  return (
    <tr key={props?.id}>
      <td>
        <span>
          <input
            checked={isSelected}
            onChange={(e) => {
              if (e.target.checked) {
                setSelectedPlaylists((prev) => [props, ...prev]);
                return;
              }

              setSelectedPlaylists((prev) =>
                prev.filter((playlist) => playlist.id !== props.id)
              );
            }}
            className="appearance-none rounded-lg! p-3! border! border-(--border1)! cursor-pointer bg-(--background2) checked:bg-(--accentOrange)! transition-colors relative
                        checked:after:content-['✓'] checked:after:absolute checked:after:text-(--text1) checked:after:text-sm checked:after:left-1/2 checked:after:top-1/2 checked:after:-translate-x-1/2 checked:after:-translate-y-1/2"
            type="checkbox"
          />
          <span className="videoInfo">
            <div className="relative">
              <img src={props?.thumbnail_url || DefaultThumbnail} alt={t("thumbnail")} loading="lazy" decoding="async" />
            </div>
            <span className="flex flex-col gap-0.5 rounded-none!">
              <h3>{props?.title}</h3>
              <h5 className="line-clamp-1 font-light!">
                {formatDescription(props?.description || t("adminNoDescription"))}
              </h5>
              <div className="videoActions">
                <Link to={`/playlist/${props?.id}`} title={t("adminOpenPlaylist")}>
                  {PermissionEyeSVG}
                </Link>
                <Link
                  to={`/edit-playlist?playlist=${props?.id}&status=${props?.status}`}
                  title={t("adminEditPlaylist")}
                >
                  {EditSVG}
                </Link>
                {canDelete && <button onClick={handleDelete} title={t("adminDeletePlaylist")}>
                  {DeleteSVG}
                </button>}
              </div>
            </span>
            <button
              type="button"
              className="mobileOptionsButton"
              aria-label={`${t("adminTableActions")}: ${props.title}`}
              aria-haspopup="dialog"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
            >
              {ThreeDotMenuSVG}
            </button>
          </span>
        </span>
        <ConfirmDialog {...dialogProps} />

        {mobileMenuPresence.mounted &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className={`fixed inset-0 z-100 flex items-end justify-center popupMotionLayer ${mobileMenuPresence.visible ? "isOpen" : ""}`} inert={!mobileMenuOpen}
              onClick={() => setMobileMenuOpen(false)}
            >
              <div className="absolute inset-0 bg-(--seethroughtBlack)" />

              <RowActionSheet
                label={`${t("adminTableActions")}: ${props.title}`}
                open={mobileMenuOpen}
                visible={mobileMenuPresence.visible}
                onClose={() => setMobileMenuOpen(false)}
              >
                <div className="flex items-center gap-3 px-4 pb-3 border-b border-(--border1)">
                  <img
                    src={props?.thumbnail_url || DefaultThumbnail}
                    alt={t("thumbnail")}
                    className="h-12 w-20 rounded-lg object-cover"
                  />
                  <p className="text-sm font-medium line-clamp-2 flex-1">
                    {props?.title}
                  </p>
                </div>

                <div className="flex flex-col py-2">
                  <button
                    onClick={handleOpenPlaylist}
                    className="flex items-center gap-4 px-4 py-3 text-left hover:bg-(--background2) active:bg-(--background3) transition-colors cursor-pointer"
                  >
                    <span className="w-6 h-6 flex items-center justify-center playSvg [&>svg]:size-5">
                      {PermissionEyeSVG}
                    </span>
                    <span>{t("adminOpenPlaylist")}</span>
                  </button>

                  <button
                    onClick={handleEditPlaylist}
                    className="flex items-center gap-4 px-4 py-3 text-left hover:bg-(--background2) active:bg-(--background3) transition-colors cursor-pointer"
                  >
                    <span className="w-6 h-6 flex items-center justify-center">
                      {EditSVG}
                    </span>
                    <span>{t("adminEditPlaylist")}</span>
                  </button>

                  {canDelete && <button
                    onClick={handleDelete}
                    className="flex items-center gap-4 px-4 py-3 text-left hover:bg-(--background2) active:bg-(--background3) transition-colors cursor-pointer"
                  >
                    <span className="w-6 h-6 flex items-center justify-center">
                      {DeleteSVG}
                    </span>
                    <span>{t("adminDeletePlaylist")}</span>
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
          id={props.id}
          value={props?.status === "public" ? "public" : "private"}
          onSave={saveVisibility}
        />
      </td>

      <td>
        <p>{formatDate(props?.created_at)}</p>
      </td>

      <td>
        <p>{formatViews(props?.view_count)}</p>
      </td>

      <td>
        <p>{props?.video_count}</p>
      </td>

      <td>
        <p>{props?.save_count}</p>
      </td>
    </tr>
  );
}

export default memo(PlaylistRow);
