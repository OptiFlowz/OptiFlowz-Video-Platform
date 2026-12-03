import { useEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from "react";
import styles from "./captionCueEditor.module.css";

type Exit = { id: number; slot: number; height: number; card: ReactElement };
type Remove = (index: number, commit: () => void) => void;
const duration = 200;

export function AnimatedCardList({ listRef, children, empty }: {
  listRef: RefObject<HTMLDivElement | null>;
  children: (remove: Remove) => ReactElement[];
  empty?: ReactNode;
}) {
  const [exits, setExits] = useState<Exit[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Set<number>());
  useEffect(() => {
    const active = timers.current;
    return () => active.forEach(timer => window.clearTimeout(timer));
  }, []);

  const cards = children(remove);
  function remove(index: number, commit: () => void) {
    const list = listRef.current;
    const row = list?.querySelectorAll<HTMLElement>(":scope > :not([data-removing])")[index];
    const height = row?.getBoundingClientRect().height;
    if (list && row && height && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const id = nextId.current++;
      const slot = Array.prototype.indexOf.call(list.children, row) as number;
      const exit = { id, slot, height, card: cards[index] };
      setExits(current => [...current, exit].sort((a, b) => a.slot - b.slot));
      const timer = window.setTimeout(() => {
        timers.current.delete(timer);
        setExits(current => {
          const removed = current.find(item => item.id === id);
          if (!removed) return current;
          return current.filter(item => item !== removed).map(item =>
            item.slot > removed.slot ? { ...item, slot: item.slot - 1 } : item);
        });
      }, duration);
      timers.current.add(timer);
    }
    // Only the visual copy lingers. Saving or editing another row sees the deletion immediately.
    commit();
  }

  const visible = [...cards];
  for (const exit of exits) {
    visible.splice(exit.slot, 0, <div key={`exit-${exit.id}`} data-removing inert aria-hidden="true"
      className={styles.removing} style={{ "--card-height": exit.height + "px", "--exit-duration": duration + "ms" } as CSSProperties}>
      {exit.card}
    </div>);
  }
  return <>
    <div ref={listRef} className={`${styles.list} appScrollbar`}>{visible}</div>
    {visible.length === 0 && empty}
  </>;
}
