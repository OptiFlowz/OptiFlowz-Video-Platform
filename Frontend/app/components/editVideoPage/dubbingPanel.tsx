import { VideoSectionHeading } from "../shared/videoSectionHeading";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AddSVG, MicrophoneSVG } from "~/constants";
import { useI18n } from "~/i18n";
import EditorPopup from "../quizEngine/EditorPopup";
import { AddAudioTrackForm } from "./addAudioTrackForm";
import { audioTracksApi, type AudioTrack } from "./audioTracks";
import styles from "./dubbingPanel.module.css";

const TrackPlayer = lazy(() => import("./trackPlayer"));

export function DubbingPanel({ videoId, token, active, videoDuration, onChanged }: {
  videoId: string; token: string; active: boolean; videoDuration?: number; onChanged: () => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const api = audioTracksApi(videoId, token);
  const [adding, setAdding] = useState(false);
  const playing = useRef<import("@mux/mux-video").default | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  const query = useQuery({
    queryKey: ["editor-audio-tracks", videoId, token], enabled: active && !!token,
    queryFn: ({ signal }) => api.list(signal), retry: false, gcTime: 0,
    refetchInterval: q => active && !q.state.error && (q.state.data?.tracks.some(track => track.status === "preparing") ||
      ["preparing", "processing", "waiting", "uploading"].includes(q.state.data?.mux_status ?? "")) ? 5000 : false,
  });
  const tracks = query.data?.tracks ?? [];
  const ready = query.data?.mux_status === "ready" && !!query.data?.mux_asset_id;
  const names = new Intl.DisplayNames([locale === "sr" ? "sr-Latn" : locale], { type: "language" });
  function languageName(code: string | null) {
    if (!code || code === "und") return "";
    try { return names.of(code) || code; } catch { return code; }
  }
  function statusLabel(status: string | null) {
    if (status === "ready") return t("editorAudioReady");
    if (status === "preparing") return t("editorAudioPreparing");
    if (status === "errored") return t("editorAudioFailed");
    return status;
  }
  const label = (track: AudioTrack) => track.name || languageName(track.language_code) || t("editorAudioTrack");
  async function mutate(action: (signal: AbortSignal) => Promise<void>) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setError(""); setBusy(true);
    try {
      await action(controller.signal);
      if (!controller.signal.aborted) {
        await query.refetch();
        await onChanged();
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error && "status" in err ? err.message : t("liveOperationFailed"));
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function remove(track: AudioTrack) {
    if (!track.can_delete || track.primary || !window.confirm(t("delete") + " · " + label(track) + "?")) return;
    void mutate(async signal => { await api.remove(track, signal); });
  }
  return <section className={`editSection ${styles.panel}`}>
    <div className={styles.heading}>
      <VideoSectionHeading icon={MicrophoneSVG}>{t("editorAudioTracks")}</VideoSectionHeading>
      {ready && <button type="button" className={`saveCaptionsBtn ${styles.add}`} aria-haspopup="dialog" disabled={busy}
        onClick={() => setAdding(true)}>{AddSVG}{t("editorAddAudioTrack")}</button>}
    </div>
    {query.isPending && !query.isError && <div className="uploadSpinner small" role="status" aria-label={t("videoLoadingData")} />}
    {query.isError && <div role="alert">{t("liveOperationFailed")} <button type="button" className="saveCaptionsBtn" onClick={() => void query.refetch()}>{t("usersRetry")}</button></div>}
    {query.data && <>
      {tracks.length === 0 && <p className="formHint">{t("editorNoAudioTracks")}</p>}
      <ul className={styles.list}>{tracks.map(track => <li key={track.id}>
        <div className={styles.row}>
          <div className={styles.meta}><strong dir="auto">{label(track)}</strong><small>
            {[track.primary && t("editorOriginalAudio"), track.name && languageName(track.language_code), statusLabel(track.status)].filter(Boolean).join(" · ")}
          </small></div>
          {active && track.audio_url && track.status === "ready" && <Suspense fallback={<div className={styles.playerPlaceholder} />}>
            <TrackPlayer src={track.audio_url} name={label(track)} duration={track.duration || (track.primary ? videoDuration : undefined)} onPlay={player => {
              if (playing.current !== player) playing.current?.pause();
              playing.current = player;
            }} />
          </Suspense>}
          {track.can_delete && !track.primary && <button type="button" className="deleteCaptionsBtn" disabled={busy}
            aria-label={t("delete") + " · " + label(track)} onClick={() => remove(track)}>{t("delete")}</button>}
        </div>
      </li>)}</ul>
      {!ready && <p className="formHint">{t("editorAudioNeedsReadyVideo")}</p>}
      {active && ready && <EditorPopup compact open={adding} title={t("editorAddAudioTrack")} onClose={() => setAdding(false)} className={styles.addDialog}>
        <AddAudioTrackForm videoId={videoId} token={token} onClose={() => setAdding(false)} onAdded={() => {
          setAdding(false);
          void query.refetch();
          void onChanged().catch(() => setError(t("liveOperationFailed")));
        }} />
      </EditorPopup>}
    </>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </section>;
}
