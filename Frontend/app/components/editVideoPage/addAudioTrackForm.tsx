import { lazy, Suspense, useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { UploadSVG } from "~/constants";
import { useI18n } from "~/i18n";
import CustomSelect from "../customSelect/customSelect";
import { EditorBusyContext } from "../quizEngine/EditorPopup";
import popup from "../quizEngine/engine.module.css";
import { audioLanguageOptions } from "./audioLanguageOptions";
import { audioFormats, audioTracksApi, validAudioFile } from "./audioTracks";
import styles from "./dubbingPanel.module.css";

const LocalAudioPreview = lazy(() => import("./localAudioPreview"));

const extensions = Object.keys(audioFormats);
const formatHint = extensions.map(ext => ext.toUpperCase()).join(", ") + " · ≤ 500 MB";

export function AddAudioTrackForm({ videoId, token, onClose, onAdded }: {
  videoId: string; token: string; onClose: () => void; onAdded: () => void;
}) {
  const { t, locale } = useI18n();
  const [language, setLanguage] = useState("en");
  const [customName, setCustomName] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const setPopupBusy = useContext(EditorBusyContext);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => { operation.current?.abort(); setPopupBusy?.(false); }, [setPopupBusy]);

  const languageOptions = audioLanguageOptions(locale);
  const languageLabel = languageOptions.find(option => option.value === language)?.label ?? language;
  const name = customName ?? languageLabel;
  const busy = progress !== null;
  const valid = file && validAudioFile(file);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (operation.current || !file || !valid) return;
    const controller = new AbortController();
    operation.current = controller;
    setPopupBusy?.(true); setError(""); setProgress(0);
    try {
      await audioTracksApi(videoId, token).add(file, language, name, controller.signal, setProgress);
      if (!controller.signal.aborted) onAdded();
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error && "status" in err ? err.message : t("liveOperationFailed"));
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) { setPopupBusy?.(false); setProgress(null); }
    }
  }
  return <form className={`quizPopupForm ${popup.settingsForm}`} onSubmit={submit}>
    <div className="quizPopupBody">
      <div className="formGroup"><label htmlFor="dub-language">{t("spokenLanguage")}</label>
        <CustomSelect id="dub-language" value={language} ariaLabel={t("spokenLanguage")} typeAhead disabled={busy}
          options={languageOptions} onChange={value => {
            setLanguage(value);
            if (!customName?.trim() || customName === languageLabel) setCustomName(null);
          }} />
      </div>
      <div className="formGroup">
        <label htmlFor="dub-name">{t("usersName")} ({t("optionalField")})</label>
        <input id="dub-name" type="text" dir="auto" value={name} maxLength={80} disabled={busy}
          onChange={event => setCustomName(event.target.value)} />
      </div>
      <label className={popup.fileDropzone}>
        <input type="file" required accept={extensions.map(ext => "." + ext).join(",")} disabled={busy}
          aria-label={t("uploadSelectFile")} aria-describedby="dub-file-hint" aria-invalid={!!file && !valid}
          onChange={event => { setFile(event.target.files?.[0] ?? null); setError(""); }} />
        <span className={popup.fileDropzoneIcon} aria-hidden="true">{UploadSVG}</span>
        <strong className={popup.fileDropzoneName} dir="auto">{file?.name || t("uploadSelectFile")}</strong>
        <span id="dub-file-hint" className={file && !valid ? styles.error : popup.fileDropzoneHint}>{formatHint}</span>
      </label>
      {file && valid && <Suspense fallback={null}><LocalAudioPreview file={file} /></Suspense>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
    <div className="mt-4 flex flex-wrap justify-end gap-3">
      <button type="button" className="button cursor-pointer rounded-full bg-(--background2) px-5 py-2.5 hover:bg-(--background3)" disabled={busy} onClick={onClose}>{t("cancel")}</button>
      <button type="submit" className="button cursor-pointer rounded-full bg-(--accentBlue) px-5 py-2.5 text-(--text1) hover:bg-(--accentBlue2) disabled:cursor-not-allowed disabled:opacity-70" disabled={busy || !valid}>{busy ? progress + "%" : t("editorAddAudioTrack")}</button>
    </div>
  </form>;
}
