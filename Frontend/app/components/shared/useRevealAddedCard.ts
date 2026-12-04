import { useLayoutEffect, useRef } from "react";

export function useRevealAddedCard(count: number) {
  const listRef = useRef<HTMLDivElement>(null);
  const pendingIndex = useRef<number | null>(null);

  useLayoutEffect(() => {
    const index = pendingIndex.current;
    pendingIndex.current = null;
    if (index === null || index !== count - 1) return;
    const virtualRow = listRef.current?.querySelector(`[data-index="${index}"]`);
    const card = virtualRow?.firstElementChild ?? listRef.current?.querySelectorAll(":scope > :not([data-removing])")[index];
    if (!(card instanceof HTMLElement)) return;

    card.dataset.justAdded = "true";
    card.querySelector<HTMLElement>("[data-card-text]")?.focus({ preventScroll: true });
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: virtualRow || reducedMotion ? "instant" : "smooth" });

    const clear = () => { delete card.dataset.justAdded; };
    const timer = window.setTimeout(clear, 1500);
    return () => { window.clearTimeout(timer); clear(); };
  }, [count]);

  function revealOnAdd(add: () => void) {
    pendingIndex.current = count;
    add();
  }

  return { listRef, revealOnAdd };
}
