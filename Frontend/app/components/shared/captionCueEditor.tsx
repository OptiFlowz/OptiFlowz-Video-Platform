import { useId, useMemo, useState } from "react";
import { CheckSVG, CloseSVG, PlaySVG } from "~/constants";
import { useI18n } from "~/i18n";
import { appendCaption, captionTimings, cueTime, readCaptions, writeCaptions, type CaptionCue, type CaptionDocument } from "./captionDocument";
import styles from "./captionCueEditor.module.css";

import { AnimatedCardList } from "./animatedCardList";
import { useRevealAddedCard } from "./useRevealAddedCard";
import { CueTimeInput } from "./cueTimeInput";

export function CaptionCueEditor({ value, onChange, readOnly = false, disabled = false, onPreview, previewReady }: {
  value: string; onChange: (value: string) => void; readOnly?: boolean; disabled?: boolean;
  onPreview?: (seconds: number) => void; previewReady?: boolean;
}) {
  const { t } = useI18n();
  const formatId = useId();
  const [source, setSource] = useState(false);
  const [draft, setDraft] = useState<{ value: string; doc: CaptionDocument } | null>(null);
  const doc = useMemo(() => draft?.value === value ? draft.doc : readCaptions(value), [draft, value]);
  const raw = source || !doc.readable;

  function commit(next: CaptionDocument) {
    const serialized = writeCaptions(next);
    setDraft({ value: serialized, doc: next });
    onChange(serialized);
  }

  function edit(index: number, field: keyof CaptionCue, input: string) {
    const block = doc.blocks[index];
    if (typeof block.content === "string") return;
    const blocks = doc.blocks.slice();
    blocks[index] = { ...block, content: { ...block.content, [field]: input } };
    commit({ ...doc, blocks });
  }

  const rows = useMemo(() => captionTimings(doc), [doc]);
  const { listRef, revealOnAdd } = useRevealAddedCard(rows.length);
  const conflict = rows.findIndex(row => row.overlapsNext);
  const timingHint = (i: number) => `${t("trimEnd")} ${i + 1} ≤ ${t("trimStart")} ${i + 2}`;
  return <div className={styles.editor}>
    <div className={styles.toolbar}>
      <div className={styles.tools} role="group" aria-label={t("captions")}>
        <button type="button" aria-pressed={!raw} className={styles.mode}
          disabled={!doc.readable} onClick={() => setSource(false)}>
          <span aria-hidden="true">{CheckSVG}</span>{t("captions")}
        </button>
        <button type="button" aria-pressed={raw} className={styles.mode} onClick={() => setSource(true)}>
          <span aria-hidden="true">{CheckSVG}</span>WebVTT</button>
      </div>
      <dl className={styles.timeKey} id={formatId} dir="ltr">
        {([["01", "durationHours"], ["02", "durationMinutes"], ["03", "durationSeconds"], ["250", "durationMilliseconds"]] as const)
          .map(([digits, unit], index) => <div key={unit}>
            <dt dir="auto">{t(unit)}</dt>
            <dd>{index > 0 && <span aria-hidden="true">{index === 3 ? "." : ":"}</span>}{digits}</dd>
          </div>)}
      </dl>
    </div>
    {raw && conflict >= 0 && <p className={styles.error} id={formatId + "-error"}>{timingHint(conflict)}</p>}
    {raw ? <textarea className="appScrollbar" aria-label="WebVTT" aria-invalid={conflict >= 0} aria-describedby={conflict >= 0 ? formatId + " " + formatId + "-error" : formatId} rows={8} readOnly={readOnly} disabled={disabled}
      value={value} placeholder={t("captionsPlaceholder")} onChange={event => {
        setSource(true);
        setDraft(null);
        onChange(event.target.value);
      }} /> : <>
      <AnimatedCardList count={rows.length} estimatedHeight={120} listRef={listRef}>
        {(i, remove) => {
          const { cue, index, invalidStart, invalidEnd, overlapsNext } = rows[i];
          const label = String(i + 1);
          return <div className={styles.cue} key={index}>
            <div className={styles.timing}>
              {(["start", "end"] as const).map(field => {
                const name = t(field === "start" ? "trimStart" : "trimEnd");
                return <CueTimeInput key={field} label={name} name={name + " " + label} describedBy={field === "end" && overlapsNext ? formatId + "-overlap-" + i
                    : field === "start" && rows[i - 1]?.overlapsNext ? formatId + "-overlap-" + (i - 1) : formatId} value={cue[field]}
                    readOnly={readOnly} disabled={disabled}
                    invalid={field === "start" ? invalidStart : invalidEnd}
                    onEdit={time => edit(index, field, time)} />;
              })}
              {(onPreview || !readOnly) && <div className={styles.actions}>
                {onPreview && <button type="button" className={styles.play} disabled={!previewReady || !Number.isFinite(cueTime(cue.start))}
                  title={t("editorVideoPreview") + " · " + cue.start.replace(/\.000$/, "")}
                  aria-label={t("editorVideoPreview") + " · " + t("captions") + " " + label}
                  onClick={() => onPreview(cueTime(cue.start) / 1000)}>{PlaySVG}</button>}
                {!readOnly && <button type="button" className={styles.remove} disabled={disabled}
                  title={t("delete") + " · " + t("captions") + " " + label}
                  aria-label={t("delete") + " · " + t("captions") + " " + label}
                  onClick={() => remove(i, () => commit({ ...doc, blocks: doc.blocks.filter((_, blockIndex) => blockIndex !== index) }))}>{CloseSVG}</button>}
              </div>}
            </div>
            {overlapsNext && <p id={formatId + "-overlap-" + i} className={styles.error}>{timingHint(i)}</p>}
            <textarea className="appScrollbar" data-card-text rows={2} dir="auto"
              aria-label={t("captions") + " " + label} readOnly={readOnly} disabled={disabled}
              value={cue.text} onChange={event => edit(index, "text", event.target.value)} />
          </div>;
        }}
      </AnimatedCardList>
      {!readOnly && <button type="button" className="addChapterBtn" disabled={disabled} onClick={() => revealOnAdd(() => commit(appendCaption(doc)))}>{t("editorAddCaption")}</button>}
    </>}
  </div>;
}
