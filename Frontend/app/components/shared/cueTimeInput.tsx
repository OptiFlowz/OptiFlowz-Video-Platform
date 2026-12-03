import { Fragment, useId, useRef, useState } from "react";
import { StopwatchSVG } from "~/constants";
import { useI18n } from "~/i18n";
import styles from "./captionCueEditor.module.css";

const units = ["durationHours", "durationMinutes", "durationSeconds", "durationMilliseconds"] as const;
const widths = [2, 2, 2, 3];
const pad = (digits: string, i: number) => digits && digits.padStart(widths[i], "0");

export function CueTimeInput({ label, name, value, onEdit, describedBy, invalid, readOnly = false, disabled, wholeSeconds = false }: {
  label: string; name: string; value: string; onEdit: (value: string) => void;
  describedBy?: string; invalid: boolean; readOnly?: boolean; disabled: boolean; wholeSeconds?: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const [typing, setTyping] = useState<{ index: number; digits: string } | null>(null);
  const [clock, fraction = "000"] = value.split(".");
  const parts = clock.split(":");
  const short = parts.length === 2;
  if (short) parts.unshift("00");
  const segments = [parts[0] ?? "", parts[1] ?? "", parts[2] ?? "", fraction];
  const focus = (i: number) => inputs.current[i]?.focus();
  function update(i: number, digits: string) {
    const next = segments.map((part, j) => j === i ? pad(digits, j) : part);
    // Keep the original two-part WebVTT notation unless the edit adds hours.
    onEdit(next.slice(!wholeSeconds && short && next[0] === "00" ? 1 : 0, 3).join(":") + (wholeSeconds ? "" : "." + next[3]));
  }
  return <div className={styles.timeField}>
    <label htmlFor={id + "-0"}>{label}</label>
    <div className={styles.timeControl} role="group" aria-label={name} aria-invalid={invalid} dir="ltr">
      {units.slice(0, wholeSeconds ? 3 : 4).map((unit, i) => <Fragment key={unit}>
        {i > 0 && <span aria-hidden="true" className={i === 3 && fraction === "000" ? styles.zeroFraction : undefined}>{i === 3 ? "." : ":"}</span>}
        <input id={id + "-" + i} ref={el => { inputs.current[i] = el; }}
          className={i === 3 && fraction === "000" ? styles.zeroFraction : undefined}
          type="text" role="spinbutton" inputMode="numeric" autoComplete="off" spellCheck={false}
          aria-label={name + " · " + t(unit)} title={t(unit)} aria-describedby={describedBy} aria-invalid={invalid}
          aria-valuemin={0} aria-valuemax={i === 0 ? undefined : i === 3 ? 999 : 59}
          aria-valuenow={/^\d+$/.test(segments[i]) ? Number(segments[i]) : undefined}
          value={typing?.index === i ? typing.digits : segments[i]} disabled={disabled} readOnly={readOnly}
          style={{ width: Math.max(widths[i], segments[i].length) + "ch" }}
          maxLength={i === 0 ? undefined : widths[i]}
          onFocus={e => e.currentTarget.select()} onClick={e => e.currentTarget.select()}
          onBlur={() => setTyping(null)}
          onChange={e => {
            const digits = e.target.value;
            if (!/^\d*$/.test(digits)) return;
            setTyping({ index: i, digits });
            update(i, digits);
            if ((i === 1 || i === 2) && digits.length === 2) focus(i + 1);
          }}
          onPaste={e => {
            if (readOnly) return;
            const pasted = e.clipboardData.getData("text").trim();
            if (!pasted.includes(":")) return;
            e.preventDefault();
            if (/^(?:\d{2,}:)?[0-5]\d:[0-5]\d(?:\.\d{3})?$/.test(pasted)) {
              setTyping(null);
              const clockPart = pasted.split(".")[0];
              onEdit(wholeSeconds ? (clockPart.length === 5 ? "00:" : "") + clockPart : pasted.includes(".") ? pasted : pasted + ".000");
            }
          }}
          onKeyDown={e => {
            if (e.ctrlKey || e.altKey || e.metaKey) return;
            if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === ":" || e.key === ".") {
              e.preventDefault();
              focus(i + (e.key === "ArrowLeft" ? -1 : 1));
            } else if (!readOnly && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
              e.preventDefault();
              const max = i === 0 ? Number.MAX_SAFE_INTEGER : i === 3 ? 999 : 59;
              const n = Math.max(0, Math.min(max, (Number(segments[i]) || 0) + (e.key === "ArrowUp" ? 1 : -1)));
              setTyping(null);
              update(i, String(n));
              requestAnimationFrame(() => {
                if (document.activeElement === inputs.current[i]) inputs.current[i]?.select();
              });
            }
          }} />
      </Fragment>)}
      <label htmlFor={id + "-2"} className={styles.clockIcon} aria-hidden="true">{StopwatchSVG}</label>
    </div>
  </div>;
}
