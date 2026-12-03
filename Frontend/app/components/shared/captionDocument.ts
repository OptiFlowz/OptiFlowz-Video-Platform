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
  return doc.blocks.map(({ content, before }) => {
    if (typeof content === "string") return before + content;
    const { prefix, start, arrow, end, settings, text, trailing } = content;
    return before + prefix + start + arrow + end + settings + "\n" + text + trailing;
  }).join("").replace(/\n/g, doc.newline);
}

export function cueTime(value: string) {
  const parts = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value);
  if (!parts) return NaN;
  return ((Number(parts[1] || 0) * 60 + Number(parts[2])) * 60 + Number(parts[3])) * 1000 + Number(parts[4]);
}

export function captionTimings(doc: CaptionDocument) {
  const rows = doc.blocks.flatMap(({ content }, index) => typeof content === "string" ? [] : [{
    cue: content, index, start: cueTime(content.start), end: cueTime(content.end),
  }]);
  return rows.map((row, i) => {
    const next = rows[i + 1];
    const overlapsNext = !!next && row.end > next.start;
    return {
      ...row, overlapsNext,
      invalidStart: !Number.isFinite(row.start) || (i > 0 && rows[i - 1].end > row.start),
      invalidEnd: !Number.isFinite(row.end) || row.end <= row.start || overlapsNext,
    };
  });
}

export function canSaveCaptions(value: string) {
  const doc = readCaptions(value);
  const rows = captionTimings(doc);
  return doc.readable && rows.length > 0 && rows.every(row =>
    !row.invalidStart && !row.invalidEnd && row.cue.text.trim());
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
