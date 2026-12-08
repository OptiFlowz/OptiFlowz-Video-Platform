import { AISVG, ChaptersSVG, CloseSVG, PlaySVG } from "~/constants";
import { useI18n } from "~/i18n";
import { AnimatedCardList } from "./animatedCardList";
import { useRevealAddedCard } from "./useRevealAddedCard";
import { CueTimeInput } from "./cueTimeInput";
import { chapterStartSeconds } from "./chapterTime";
import { VideoSectionHeading } from "./videoSectionHeading";
import styles from "./captionCueEditor.module.css";

type Chapter = { timestamp: string; title: string };
type Props = {
  chapters: Chapter[];
  modified: boolean;
  ready?: boolean;
  hasCaptions: boolean;
  generating: boolean;
  saving: boolean;
  previewReady: boolean;
  onPreview: (seconds: number) => void;
  onGenerate: () => void;
  onAdd: () => void;
  onEdit: (index: number, field: keyof Chapter, value: string) => void;
  onRemove: (index: number) => void;
  onDiscard: () => void;
  onSave: () => void;
};

export function VideoChapterEditor({ chapters, modified, ready = true, hasCaptions, generating, saving,
  previewReady, onPreview, onGenerate, onAdd, onEdit, onRemove, onDiscard, onSave }: Props) {
  const { t } = useI18n();
  const { listRef, revealOnAdd } = useRevealAddedCard(chapters.length);
  const busy = generating || saving;
  return <section className="editSection">
    <div className="captionToolbar">
      <div className="captionToolbarControls">
        <VideoSectionHeading icon={ChaptersSVG}>{t("chapters")}</VideoSectionHeading>
        <button type="button" className="generateAIBtn" disabled={!ready || !hasCaptions || busy}
          onClick={onGenerate}>{AISVG}{t("editorGenerateAI")}</button>
      </div>
    </div>
    <div className="formGroup">
      <div className={`chaptersContainer ${styles.editor}`}>
        {generating ? <div className="captionsLoadingState" role="status">
          <div className="uploadSpinner small" /><p>{t("uploadPhase_generating_chapters")}</p>
        </div> : <AnimatedCardList count={chapters.length} estimatedHeight={100} listRef={listRef} empty={<p className="noChapters">
          {t(hasCaptions ? "editorNoChapters" : "editorChaptersRequireCaptions")}
        </p>}>
          {(index, remove) => {
            const chapter = chapters[index];
            const seconds = chapterStartSeconds(chapter.timestamp);
            const name = chapter.title || String(index + 1);
            return <div key={index} className={styles.cue}>
              <div className={`${styles.timing} ${styles.chapterTiming}`}>
                <CueTimeInput wholeSeconds label={t("trimStart")} name={t("trimStart") + " " + (index + 1)}
                  value={chapter.timestamp} disabled={busy} invalid={!Number.isFinite(seconds)}
                  onEdit={value => onEdit(index, "timestamp", value)} />
                <div className={styles.actions}>
                  <button type="button" className={styles.play} disabled={!previewReady || !Number.isFinite(seconds)}
                    aria-label={t("editorVideoPreview") + " · " + name} onClick={() => onPreview(seconds)}>{PlaySVG}</button>
                  <button type="button" className={styles.remove} disabled={busy}
                    aria-label={t("delete") + " · " + name} onClick={() => remove(index, () => onRemove(index))}>{CloseSVG}</button>
                </div>
              </div>
              <input type="text" data-card-text className={`chapterTitle ${styles.chapterName}`} value={chapter.title} disabled={busy}
                aria-label={t("chapterTitlePlaceholder") + " " + (index + 1)} placeholder={t("chapterTitlePlaceholder")}
                onChange={event => onEdit(index, "title", event.target.value)} />
            </div>;
          }}
        </AnimatedCardList>}
        <button type="button" className="addChapterBtn" disabled={busy} onClick={() => revealOnAdd(onAdd)}>{t("editorAddChapter")}</button>
      </div>
      <div className="captionsActions">
        <p className="formHint">{modified && <span className="unsavedIndicator">{t("editorUnsavedChanges")}</span>}</p>
        <div className="captionsButtonGroup">
          {modified && <button type="button" className="cancelBtn thumbnailCancelBtn" disabled={busy} onClick={onDiscard}>{t("cancel")}</button>}
          <button type="button" className="saveCaptionsBtn" disabled={!ready || !modified || busy || chapters.some(chapter => !Number.isFinite(chapterStartSeconds(chapter.timestamp)))} onClick={onSave}>
            {saving ? <><div className="uploadSpinner tiny" />{t("saving")}</> : t("save")}
          </button>
        </div>
      </div>
    </div>
  </section>;
}
