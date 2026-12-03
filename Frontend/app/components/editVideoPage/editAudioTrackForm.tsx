import { useContext, useEffect, useId, useRef, useState, type FormEvent } from "react";
import CustomSelect from "../customSelect/customSelect";
import { audioLanguageOptions } from "./audioLanguageOptions";
import { useI18n } from "~/i18n";
import { EditorBusyContext } from "../quizEngine/EditorPopup";
import popup from "../quizEngine/engine.module.css";
import { audioTracksApi, type AudioTrack } from "./audioTracks";
import styles from "./dubbingPanel.module.css";

export function EditAudioTrackForm({ videoId, token, track, onClose, onSaved }: {
  videoId: string; token: string; track: AudioTrack; onClose: () => void; onSaved: () => void;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const [name, setName] = useState(track.name ?? "");
  const [language, setLanguage] = useState(track.language_code ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const setPopupBusy = useContext(EditorBusyContext);
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => { operation.current?.abort(); setPopupBusy?.(false); }, [setPopupBusy]);

  const changes = {
    ...(name.trim() !== (track.name ?? "") && { name: name.trim() }),
    ...(!track.primary && language !== (track.language_code ?? "") && { language_code: language }),
  };
  const invalidName = changes.name !== undefined && (!changes.name || changes.name.length > 80);
  const canSave = Object.keys(changes).length > 0 && !invalidName;
  const languageOptions = audioLanguageOptions(locale, track.language_code ?? null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true); setPopupBusy?.(true); setError("");
    try {
      await audioTracksApi(videoId, token).update(track.id, changes, controller.signal);
      if (!controller.signal.aborted) onSaved();
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error && "status" in err ? err.message : t("liveOperationFailed"));
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) { setPopupBusy?.(false); setBusy(false); }
    }
  }

  return <form className={`quizPopupForm ${popup.settingsForm}`} onSubmit={submit}>
    <div className="quizPopupBody">
      <div className="formGroup">
        <label htmlFor={id + "-name"}>{t("usersName")}</label>
        <input id={id + "-name"} type="text" dir="auto" value={name} maxLength={80} disabled={busy}
          aria-invalid={invalidName} onChange={event => setName(event.target.value)} />
      </div>
      <div className="formGroup">
        <label htmlFor={id + "-language"}>{t("spokenLanguage")}</label>
        <CustomSelect id={id + "-language"} ariaLabel={t("spokenLanguage")} value={language}
          options={languageOptions} typeAhead disabled={busy || track.primary} onChange={setLanguage} />
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
    <div className="mt-4 flex flex-wrap justify-end gap-3">
      <button type="button" className="button cursor-pointer rounded-full bg-(--background2) px-5 py-2.5 hover:bg-(--background3)" disabled={busy} onClick={onClose}>{t("cancel")}</button>
      <button type="submit" className="saveCaptionsBtn" disabled={busy || !canSave}>{busy ? t("saving") : t("save")}</button>
    </div>
  </form>;
}
