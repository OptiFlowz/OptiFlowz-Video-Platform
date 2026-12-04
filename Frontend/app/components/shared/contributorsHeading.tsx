import { useRef, useState } from "react";
import { AddSVG, PeopleSVG } from "~/constants";
import { useI18n } from "~/i18n";
import { CreateContributorDialog } from "../speakersChairsPage/createContributorDialog";
import { VideoSectionHeading } from "./videoSectionHeading";
import type { Contributor } from "../uploadPage/contributorSearch";

type Props = {
  allowCreate: boolean;
  token: string;
  onAddSpeaker: (person: Contributor) => void;
  onAddChair: (person: Contributor) => void;
};

export function ContributorsHeading({ allowCreate, token, onAddSpeaker, onAddChair }: Props) {
  const { t } = useI18n();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<"speaker" | "chair">("speaker");

  return <div className="contributorFieldHeading">
    <VideoSectionHeading icon={PeopleSVG}>{t("contributors")}</VideoSectionHeading>
    {allowCreate && <>
      <button type="button" ref={trigger} className="saveCaptionsBtn" aria-haspopup="dialog"
        disabled={!token} onClick={() => { setRole("speaker"); setOpen(true); }}>
        {AddSVG} {t("personAdd")}
      </button>
      <CreateContributorDialog open={open} token={token}
        onClose={() => { setOpen(false); trigger.current?.focus(); }}
        onCreated={person => (role === "chair" ? onAddChair : onAddSpeaker)({
          id: person.id, name: person.name, image_url: person.image_url ?? undefined,
        })}>
        <legend className="sr-only">{t("contributors")}</legend>
        {(["speaker", "chair"] as const).map(value => <label key={value}>
          <input type="radio" name="contributorRole" value={value} checked={role === value}
            onChange={() => setRole(value)} />
          <span>{t(value === "speaker" ? "speakersTitle" : "chairsTitle")}</span>
        </label>)}
      </CreateContributorDialog>
    </>}
  </div>;
}
