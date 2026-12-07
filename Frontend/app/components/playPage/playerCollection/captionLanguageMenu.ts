import { MediaCaptionsMenu } from "media-chrome/dist/menu/media-captions-menu.js";
import type { TextTrackLike } from "media-chrome/dist/utils/TextTrackLike.js";
import { captionLanguageName, draftCaptionSuffix } from "../../shared/captionLanguage";

class CaptionLanguageMenu extends MediaCaptionsMenu {
  private get languageNames() {
    const locale = document.documentElement.lang;
    return new Intl.DisplayNames(locale === "sr" ? "sr-Latn" : locale || undefined, { type: "language" });
  }

  override get mediaSubtitlesList() {
    const names = this.languageNames;
    const choices = new Map<string, { track: TextTrackLike; priority: number }>();
    const showing = this.mediaSubtitlesShowing;
    for (const track of super.mediaSubtitlesList) {
      const name = captionLanguageName(names, track.language ?? "", track.label);
      const selected = showing.some(active => active.kind === track.kind &&
        active.language === track.language && active.label === track.label);
      const priority = selected ? 2 : Number(track.label?.endsWith(draftCaptionSuffix) === true);
      if (priority > (choices.get(name)?.priority ?? -1)) {
        choices.set(name, { track, priority });
      }
    }
    return Array.from(choices.values(), choice => choice.track);
  }

  override set mediaSubtitlesList(tracks: TextTrackLike[]) {
    super.mediaSubtitlesList = tracks;
  }

  override formatMenuItemText(text: string, track?: TextTrackLike) {
    return track ? captionLanguageName(this.languageNames, track.language ?? "", track.label) : text;
  }
}

if (!customElements.get("player-caption-language-menu")) {
  customElements.define("player-caption-language-menu", CaptionLanguageMenu);
}
