import { useRef } from "react";
import { useI18n } from "~/i18n";
import ProfileTabs from "../library/ProfileTabs";

const tabs = [
  ["details", "videoDetails"],
  ["contributors", "contributors"],
  ["chapters", "chapters"],
  ["captions", "captions"],
  ["dubbing", "editorDubbing"],
  ["visibility", "visibility"],
  ["preview", "editorVideoPreview"],
] as const;

export type VideoEditorTab = typeof tabs[number][0];

export function VideoEditorTabs({ active, onChange }: {
  active: VideoEditorTab; onChange: (tab: VideoEditorTab) => void;
}) {
  const { t } = useI18n();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  return <ProfileTabs label={t("videoEditTitle")} className="videoEditorTabs">
    {tabs.map(([id, label], index) => <button key={id} type="button" role="tab"
      id={`video-editor-tab-${id}`} aria-controls={`video-editor-panel-${id}`}
      aria-selected={active === id} tabIndex={active === id ? 0 : -1}
      ref={el => { buttons.current[index] = el; }}
      onClick={() => onChange(id)} onKeyDown={event => {
        let next = index;
        switch (event.key) {
          case "ArrowRight": next = (index + 1) % tabs.length; break;
          case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
          case "Home": next = 0; break;
          case "End": next = tabs.length - 1; break;
          default: return;
        }
        event.preventDefault();
        onChange(tabs[next][0]);
        buttons.current[next]?.focus();
      }}>{t(label)}</button>)}
  </ProfileTabs>;
}
