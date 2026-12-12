import { useId, useMemo } from "react";
import { VideoSectionHeading } from "../shared/videoSectionHeading";
import { LanguageMenuSVG, MUX_SPOKEN_LANGUAGES } from "~/constants";
import { useI18n } from "~/i18n";
import CustomSelect from "../customSelect/customSelect";
import statusStyles from "./uploadStatus.module.css";

export function videoUploadOptions(subtitleOption: string, normalizeAudio: boolean) {
  const language = MUX_SPOKEN_LANGUAGES.find(option => option.code === subtitleOption);
  return {
    normalize_audio: normalizeAudio,
    generate_subtitles: subtitleOption !== "none",
    ...(subtitleOption !== "none" ? { language_code: subtitleOption } : {}),
    ...(language ? { language_name: language.name } : {}),
  };
}

export function VideoUploadOptions({ subtitleOption, onSubtitleChange, normalizeAudio, onNormalizeChange, disabled }: {
  subtitleOption: string; onSubtitleChange: (value: string) => void;
  normalizeAudio: boolean; onNormalizeChange: (value: boolean) => void; disabled: boolean;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const options = useMemo(() => {
    const languageNames = new Intl.DisplayNames([locale === "sr" ? "sr-Latn" : locale], { type: "language" });
    return [
      { value: "none", label: t("uploadNoSubtitles") },
      { value: "auto", label: t("spokenLanguageAuto") },
      ...MUX_SPOKEN_LANGUAGES.map((lang) => ({
        value: lang.code,
        label: `${languageNames.of(lang.code) || lang.name} - ${lang.code}`,
      })),
    ];
  }, [locale, t]);
  return <>
    <div className={`formGroup mt-2 ${statusStyles.languageGroup}`}>
      <VideoSectionHeading as="label" htmlFor={id} icon={LanguageMenuSVG}>{t("spokenLanguage")}</VideoSectionHeading>
      <p className="formHint">{t("spokenLanguageAutoHelp")}</p>
      <div className="captionsInputRow">
        <CustomSelect
          id={id}
          rootClassName="spokenLanguageSelect"
          value={subtitleOption}
          onChange={onSubtitleChange}
          options={options}
          ariaLabel={t("spokenLanguage")}
          triggerClassName={`languageSelect ${disabled ? "disabled" : ""}`}
          disabled={disabled}
        />
      </div>
    </div>
    <div className="formGroup mt-7.5">
      <label className={statusStyles.scheduleToggle}>
        <input
          type="checkbox"
          checked={normalizeAudio}
          onChange={(event) => onNormalizeChange(event.target.checked)}
          disabled={disabled}
        />
        <span>{t("uploadNormalizeAudio")}</span>
      </label>
    </div>
  </>;
}
