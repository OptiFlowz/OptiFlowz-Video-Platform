import { TranscriptSVG } from "~/constants";
import { useI18n } from "~/i18n";

export function CaptionStatusMessage({ status, language, onRetry, retrying }: {
  status: "loading" | "available" | "not_available" | "generating" | "error";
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
        <span>{busy ? t("editorCaptionsReadyHelp") : t("editorCaptionsCreateHelp")}</span>
      </div>
    </div>
  );
}
