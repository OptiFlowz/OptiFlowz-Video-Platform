import { useRef, useState } from "react";
import { readCaptions } from "./captionDocument";
import { TranscriptSVG, UploadSVG } from "~/constants";
import { useI18n } from "~/i18n";

function CaptionDraftActions({ onStart }: { onStart: (vtt?: string) => void }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [invalidFile, setInvalidFile] = useState(false);
  const [reading, setReading] = useState(false);

  async function importFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setInvalidFile(false);
    setReading(true);
    try {
      const text = await file.text();
      const doc = readCaptions(text);
      if (!doc.readable || !doc.blocks.some(block => typeof block.content !== "string")) {
        throw new Error("Invalid WebVTT");
      }
      // A language change or a different action can dismiss this picker mid-read.
      if (inputRef.current === input) onStart(text);
    } catch {
      if (inputRef.current === input) setInvalidFile(true);
    } finally {
      if (inputRef.current === input) setReading(false);
    }
  }

  return <>
    <div className="captionDraftActions">
      <button type="button" className="manualCaptionBtn" onClick={() => onStart()}>{t("editorAddCaptionsManually")}</button>
      <button type="button" className="manualCaptionBtn" disabled={reading} onClick={() => inputRef.current?.click()}>
        <span aria-hidden="true">{UploadSVG}</span>{t("editorUploadWebVtt")}
      </button>
      <input ref={inputRef} type="file" hidden accept=".vtt,text/vtt"
        aria-label={t("editorUploadWebVtt")} onChange={event => void importFile(event.currentTarget)} />
    </div>
    {invalidFile && <p className="captionFileError" role="alert">{t("editorInvalidWebVttFile")}</p>}
  </>;
}

export function CaptionStatusMessage({ status, language, onRetry, retrying, onStartDraft }: {
  status: "loading" | "available" | "not_available" | "generating" | "error";
  onStartDraft?: (vtt?: string) => void;
  onRetry?: () => void;
  retrying?: boolean;
  language: string;
}) {
  const { t } = useI18n();
  if (status === "available") return null;
  if (status === "error") return (
    <div className="captionsNotAvailable" role="alert">
      <p>{t("editorCaptionsLoadFailed")}</p>
      {onRetry && <button type="button" className="saveCaptionsBtn" onClick={onRetry} disabled={retrying}>{t("usersRetry")}</button>}
    </div>
  );
  const busy = status === "loading" || status === "generating";

  return (
    <div className={busy ? "captionsLoadingState" : "captionsNotAvailable"} role="status" aria-live="polite">
      <span className="captionStatusIcon" aria-hidden="true">
        {busy ? <span className="uploadSpinner small" /> : TranscriptSVG}
      </span>
      <div className="captionStatusCopy">
        <p>{busy ? t(status === "generating" ? "generatingCaptions" : "checkingCaptions") : t("editorNoCaptions", { language })}</p>
        {!busy && onStartDraft
          ? <CaptionDraftActions key={language} onStart={onStartDraft} />
          : <span>{busy ? t("editorCaptionsReadyHelp") : t("editorCaptionsCreateHelp")}</span>}
      </div>
    </div>
  );
}
