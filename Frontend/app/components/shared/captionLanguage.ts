// Media Chrome identifies tracks by kind, language and label. Keep the draft
// distinguishable from the published track when selecting it in the preview.
export const draftCaptionSuffix = " (preview)";

export function captionLanguageName(names: Intl.DisplayNames, language: string, label = "") {
  const code = language.trim().replaceAll("_", "-");
  if (code && !/^(auto|und)$/i.test(code)) {
    try {
      const name = names.of(code);
      if (name) return name;
    } catch {
      // Older uploads can have a free-form language instead of a BCP 47 tag.
    }
  }
  const cleanLabel = label.replace(/ \(preview\)$/, "").trim();
  return cleanLabel && !/^auto[- ]generated captions/i.test(cleanLabel)
    ? cleanLabel : names.of("und") || "und";
}
