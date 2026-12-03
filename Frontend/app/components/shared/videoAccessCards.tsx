import { VideoSectionHeading } from "./videoSectionHeading";
import type { ReactNode } from "react";
import { LockSVG, PublicSVG } from "~/constants";
import { useI18n } from "~/i18n";
import type { PlaybackPolicy } from "../playback/useVideoPlayback";

type AccessChoiceProps<T extends string> = {
  name: string; labelledBy: string; value: T | null; disabled: boolean;
  options: readonly { value: T; label: string }[]; onChange: (value: T) => void; help: string;
};

function AccessChoice<T extends string>({ name, labelledBy, value, disabled, options, onChange, help }: AccessChoiceProps<T>) {
  return <>
    <fieldset className="accessChoices" aria-labelledby={labelledBy} aria-describedby={name + "-help"} disabled={disabled}>
      {options.map(option => <label key={option.value}>
        <input type="radio" name={name} value={option.value} checked={value === option.value}
          onChange={() => onChange(option.value)} />
        <span>{option.label}</span>
      </label>)}
    </fieldset>
    <p className="formHint" id={name + "-help"}>{help}</p>
  </>;
}

type CardProps<T extends string> = Pick<AccessChoiceProps<T>, "name" | "value" | "onChange" | "disabled"> & { children?: ReactNode };

export function VideoVisibilityCard({ children, ...choice }: CardProps<"public" | "private">) {
  const { t } = useI18n();
  const heading = choice.name + "-heading";
  return <section className="editSection accessCard" aria-labelledby={heading}>
    <VideoSectionHeading id={heading} icon={PublicSVG}>{t("visibility")}</VideoSectionHeading>
    <AccessChoice {...choice} labelledBy={heading}
      options={[{ value: "public", label: t("adminPublic") }, { value: "private", label: t("adminPrivate") }]}
      help={t(choice.value === "public" ? "editorPublicHelp" : "editorPrivateHelp")} />
    {children}
  </section>;
}

export function PlaybackProtectionCard({ children, ...choice }: CardProps<PlaybackPolicy>) {
  const { t } = useI18n();
  const heading = choice.name + "-heading";
  return <section className="editSection accessCard" aria-labelledby={heading}>
    <VideoSectionHeading id={heading} icon={LockSVG}>{t("playbackProtection")}</VideoSectionHeading>
    <AccessChoice {...choice} labelledBy={heading}
      options={[{ value: "signed", label: t("playbackSigned") }, { value: "public", label: t("playbackPublic") }]}
      help={t(choice.value === "public" ? "playbackPublicHelp" : "playbackSignedHelp")} />
    {children}
  </section>;
}
