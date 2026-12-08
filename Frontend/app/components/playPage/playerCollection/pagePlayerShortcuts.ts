import type MuxPlayerElement from "@mux/mux-player";

// Forward the original pair of key events through Media Chrome so focused and
// page-level shortcuts use the same seek offsets, commands and key preferences.
export function bindPagePlayerShortcuts(getPlayer: () => MuxPlayerElement | null) {
  function forward(event: KeyboardEvent) {
    const player = getPlayer();
    const controller = player?.mediaController;
    if (!controller || !player || !player.getClientRects().length || event.defaultPrevented ||
        event.isComposing || event.ctrlKey || event.altKey || event.metaKey ||
        event.composedPath().includes(player)) return;
    const target = event.target;
    if (!(target instanceof Element) || (target instanceof HTMLElement && target.isContentEditable) ||
        target.closest('input, textarea, select, [role="tablist"], [role="slider"], [role="textbox"], [role="listbox"], [role="menu"], [role="dialog"]') ||
        ((event.key === " " || event.key === "Enter") && target.closest('button, a[href], [role="button"]')) ||
        Array.from(document.querySelectorAll('dialog[open], [aria-modal="true"]')).some(dialog => dialog.getClientRects().length)) return;
    const forwarded = new KeyboardEvent(event.type, {
      key: event.key, code: event.code, shiftKey: event.shiftKey, repeat: event.repeat, cancelable: true,
    });
    if (!controller.dispatchEvent(forwarded)) event.preventDefault();
  }
  document.addEventListener("keydown", forward);
  document.addEventListener("keyup", forward);
  return () => {
    document.removeEventListener("keydown", forward);
    document.removeEventListener("keyup", forward);
  };
}
