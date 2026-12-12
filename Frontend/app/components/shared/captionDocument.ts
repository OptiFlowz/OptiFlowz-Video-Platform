// Keep the surrounding WebVTT syntax so editing one cue preserves cue IDs,
// positioning, comments, styles and line breaks in the rest of the track.
export type CaptionCue = { start: string; end: string; text: string };
type CueBlock = CaptionCue & { prefix: string; arrow: string; settings: string; trailing: string };
export type CaptionBlock = { content: string | CueBlock; before: string };
export type CaptionDocument = { blocks: CaptionBlock[]; newline: string; readable: boolean };

export function readCaptions(value: string): CaptionDocument {
  const newline = value.match(/\r\n|\r|\n/)?.[0] ?? "\n";
  const parts = (value || "WEBVTT").replace(/\r\n?/g, "\n").split(/(\n{2,})/);
  const blocks: CaptionBlock[] = [];
  let readable = /^\uFEFF?WEBVTT(?:[ \t\n]|$)/.test(parts[0]) && !parts[0].includes("-->");
  for (let i = 0; i < parts.length; i += 2) {
    const raw = parts[i];
    const block: CaptionBlock = { content: raw, before: parts[i - 1] || "" };
    blocks.push(block);
    if (i === 0 || !raw || /^(?:NOTE(?:[ \t\n]|$)|(?:STYLE|REGION)(?:\n|$))/.test(raw)) continue;
    const trailing = raw.endsWith("\n") ? "\n" : "";
    const lines = (trailing ? raw.slice(0, -1) : raw).split("\n");
    const timingLine = lines[0].includes("-->") ? 0 : 1;
    const match = lines[timingLine]?.match(/^([ \t]*)(\S*)([ \t]+-->[ \t]+)(\S*)([^\n]*)$/);
    if (!match) {
      readable = false;
      continue;
    }
    block.content = {
      prefix: (timingLine ? lines[0] + "\n" : "") + match[1],
      start: match[2], arrow: match[3], end: match[4], settings: match[5],
      text: lines.slice(timingLine + 1).join("\n"), trailing,
    };
  }
  return { blocks, newline, readable };
}

export function writeCaptions(doc: CaptionDocument) {
  const value = doc.blocks.map(({ content, before }) => {
    if (typeof content === "string") return before + content;
    const { prefix, start, arrow, end, settings, text, trailing } = content;
    return before + prefix + start + arrow + end + settings + "\n" + text + trailing;
  }).join("");
  return doc.newline === "\n" ? value : value.replace(/\n/g, doc.newline);
}

export function cueTime(value: string) {
  const parts = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value);
  if (!parts) return NaN;
  return ((Number(parts[1] || 0) * 60 + Number(parts[2])) * 60 + Number(parts[3])) * 1000 + Number(parts[4]);
}

type CaptionTiming = {
  cue: CueBlock;
  index: number;
  start: number;
  end: number;
  invalidStart: boolean;
  invalidEnd: boolean;
  overlapsNext: boolean;
};

export function captionTimings(doc: CaptionDocument) {
  const rows: CaptionTiming[] = [];
  doc.blocks.forEach(({ content }, index) => {
    if (typeof content === "string") return;
    const start = cueTime(content.start);
    const end = cueTime(content.end);
    const previous = rows[rows.length - 1];
    const overlapsPrevious = !!previous && previous.end > start;
    if (overlapsPrevious) {
      previous.overlapsNext = true;
      previous.invalidEnd = true;
    }
    rows.push({
      cue: content, index, start, end, overlapsNext: false,
      invalidStart: !Number.isFinite(start) || overlapsPrevious,
      invalidEnd: !Number.isFinite(end) || end <= start,
    });
  });
  return rows;
}

export function canSaveCaptions(value: string) {
  const doc = readCaptions(value);
  if (!doc.readable) return false;
  let previousEnd = 0;
  for (const { content } of doc.blocks) {
    if (typeof content === "string") continue;
    const start = cueTime(content.start);
    const end = cueTime(content.end);
    if (!content.text.trim() || !Number.isFinite(start) || !Number.isFinite(end) ||
        start < previousEnd || end <= start) return false;
    previousEnd = end;
  }
  return previousEnd > 0;
}

function formatTime(ms: number) {
  const time = [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60];
  return time.map(part => String(part).padStart(2, "0")).join(":") + "." + String(ms % 1000).padStart(3, "0");
}

export function appendCaption(doc: CaptionDocument): CaptionDocument {
  const lastCue = doc.blocks.map(block => block.content).reverse().find(content => typeof content !== "string");
  const start = (lastCue && cueTime(lastCue.end)) || 0;
  return { ...doc, blocks: [
    ...doc.blocks,
    { before: "\n\n", content: { prefix: "", start: formatTime(start), arrow: " --> ", end: formatTime(start + 3000), settings: "", text: "", trailing: "" } },
  ] };
}
