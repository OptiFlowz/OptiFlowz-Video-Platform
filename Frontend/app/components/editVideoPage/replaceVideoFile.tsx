import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchFn } from "~/API";
import { UploadSVG } from "~/constants";
import { useI18n } from "~/i18n";
import PostDialog from "../posts/PostDialog";
import { VideoFilePicker } from "../uploadPage/videoFilePicker";
import { VideoUploadOptions, videoUploadOptions } from "../uploadPage/videoUploadOptions";
import { uploadFileToMux } from "../uploadPage/uploadFileToMux";
import styles from "../uploadPage/uploadStatus.module.css";

type Replacement = {
  id: string;
  status: "waiting" | "preparing" | "completed" | "errored" | "timed_out" | "cancelled";
};

export function ReplaceVideoFile({ videoId, title, token, onCompleted }: {
  videoId: string; title: string; token: string; onCompleted: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [recording, setRecording] = useState(false);
  const [editing, setEditing] = useState(false);
  const [subtitle, setSubtitle] = useState("none");
  const [normalize, setNormalize] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [tracking, setTracking] = useState<{ id: string; fileName: string } | null>(null);
  const [feedback, setFeedback] = useState("");
  const transfer = useRef<AbortController | null>(null);
  const observed = useRef<string | null>(null);
  const previousJob = useRef<string | null>(null);
  const route = `api/video-moderation/${encodeURIComponent(videoId)}/replace-video`;
  const status = useQuery({
    queryKey: ["video-replacement", videoId, token],
    queryFn: async ({ signal }) => {
      const result = await fetchFn<{ replacement: Replacement | null }>({
        route, options: { headers: { Authorization: `Bearer ${token}` }, signal, cache: "no-store" },
      });
      return result.replacement;
    },
    enabled: !!token,
    retry: false,
    gcTime: 0,
    refetchInterval: query => {
      const current = query.state.data;
      if (tracking || current?.status === "waiting" || current?.status === "preparing") return 5000;
      return false;
    },
  });
  useEffect(() => () => transfer.current?.abort(), []);

  useEffect(() => {
    const current = status.data;
    if (!current) return;
    if (tracking && current.id !== tracking.id) {
      // A replica can still return the previous job immediately after the upload.
      if (current.id === previousJob.current) return;
      setTracking(null);
      observed.current = null;
      setFeedback(t("editorUploadFailed"));
      return;
    }
    if (current.status === "preparing" || current.status === "waiting") {
      observed.current = current.id;
      return;
    }
    if (current.id !== (tracking?.id ?? observed.current)) return;
    observed.current = null;
    setTracking(null);
    if (current.status === "completed") {
      setFeedback(t("uploadPhase_complete"));
      onCompleted();
    } else {
      setFeedback(t("editorUploadFailed"));
    }
  }, [status.data, tracking, onCompleted, t]);

  async function replace() {
    if (!file || transfer.current || !confirming) return;
    const controller = new AbortController();
    transfer.current = controller;
    setConfirming(false);
    setProgress(0);
    setFeedback("");
    try {
      const result = await fetchFn<{ replacement_id: string; upload: { upload_url: string } }>({
        route,
        options: {
          method: "POST", signal: controller.signal,
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify(videoUploadOptions(subtitle, normalize)),
        },
      });
      controller.signal.throwIfAborted();
      if (!result?.replacement_id || !result.upload?.upload_url) throw new Error(t("editorUploadFailed"));
      const xhr = new XMLHttpRequest();
      controller.signal.addEventListener("abort", () => xhr.abort(), { once: true });
      await uploadFileToMux(result.upload.upload_url, file, xhr, setProgress);
      previousJob.current = status.data?.id ?? null;
      setTracking({ id: result.replacement_id, fileName: file.name });
      void status.refetch();
      setOpen(false);
      setFile(null);
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error && "status" in error ? error.message : t("editorUploadFailed");
        setFeedback(message);
        void status.refetch();
      }
    } finally {
      transfer.current = null;
      if (!controller.signal.aborted) setProgress(null);
    }
  }

  const uploading = progress !== null;
  const processing = !!tracking || status.data?.status === "preparing";
  const processingNotice = processing && <div role="status" className={styles.replacementStatus}>
    <span className={styles.statusIcon} aria-hidden="true"><span className="uploadSpinner small" /></span>
    <div className={styles.body}>
      <strong>{t("processingReplacementFile")}</strong>
      {tracking?.fileName && <p dir="auto">{tracking.fileName}</p>}
      {status.isError && <p>{t("uploadStatusRetrying")}</p>}
    </div>
  </div>;
  return <>
    {!open && processingNotice}
    <button type="button" className="uploadBtn editorAction" disabled={processing || !token}
      onClick={() => {
        setFile(null);
        setRecording(false);
        setEditing(false);
        setSubtitle("none");
        setNormalize(false);
        setFeedback("");
        setOpen(true);
      }}>
      <span aria-hidden="true">{UploadSVG}</span>
      {t("replaceVideoFile")}
    </button>
    {!open && !processing && feedback && <p role="status" className={styles.hint}>{feedback}</p>}
    {open && <PostDialog title={t(uploading ? "uploadPhaseUploading" : "replaceVideoFile")}
      className={uploading ? styles.transferDialog : `${styles.page} ${styles.replaceDialog}`}
      headerActions={uploading ? <span className={styles.statusPercent}>{progress}%</span> : undefined}
      busy={uploading} onClose={() => setOpen(false)}>
      {close => progress !== null ? <>
        <p className={styles.transferName} dir="auto">{file?.name}</p>
        <div className={styles.progress} role="progressbar" aria-label={t("uploadPhaseUploading")}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <span style={{ width: `${progress}%` }} />
        </div>
      </> : <>
        <VideoFilePicker file={file} onChange={setFile} disabled={uploading} recording={recording}
          onRecordingChange={setRecording} editing={editing} onEditingChange={setEditing} />
        <VideoUploadOptions subtitleOption={subtitle} onSubtitleChange={setSubtitle} normalizeAudio={normalize}
          onNormalizeChange={setNormalize} disabled={uploading} />
        {processingNotice}
        {!processing && feedback && <p role="status">{feedback}</p>}
        <div className="bottomBtns">
          <button type="button" className="cancelBtn" disabled={uploading} onClick={close}>{t("cancel")}</button>
          <button type="button" className="uploadBtn" disabled={!file || uploading || processing || recording || editing}
            onClick={() => setConfirming(true)}>{t("changeVideoFile")}</button>
        </div>
      </>}
    </PostDialog>}
    {confirming && file && <PostDialog title={t("changeVideoFile")} className={styles.replaceDialog} onClose={() => setConfirming(false)}>
      {close => <>
        <p>{t("confirmReplaceVideoFile", { title, file: file.name })}</p>
        <div className="bottomBtns">
          <button type="button" className="cancelBtn" onClick={close}>{t("cancel")}</button>
          <button type="button" className="uploadBtn" onClick={() => void replace()}>{t("changeVideoFile")}</button>
        </div>
      </>}
    </PostDialog>}
  </>;
}
