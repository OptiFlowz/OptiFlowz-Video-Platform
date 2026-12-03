import { EUROPEAN_LANGUAGES } from "~/constants";
import type { CustomSelectOption } from "../customSelect/customSelect";

export function audioLanguageOptions(locale: string, storedCode?: string | null): CustomSelectOption[] {
  const names = new Intl.DisplayNames([locale === "sr" ? "sr-Latn" : locale], { type: "language", fallback: "none" });
  const options: CustomSelectOption[] = EUROPEAN_LANGUAGES.map(({ code, name }) => ({
    value: code, label: names.of(code) ?? name,
  }));
  if (storedCode !== undefined && !options.some(option => option.value === storedCode)) {
    let label = names.of("und") ?? "—";
    if (storedCode) {
      try { label = names.of(storedCode) ?? label; } catch { /* Keep the existing value even if its tag is invalid. */ }
    }
    options.unshift({ value: storedCode ?? "", label, hidden: !storedCode });
  }
  return options;
}
