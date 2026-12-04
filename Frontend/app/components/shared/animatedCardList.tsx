import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { memo, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode, type RefObject } from "react";
import styles from "./captionCueEditor.module.css";

type Exit = { id: number; slot: number; height: number; card: ReactElement };
type Remove = (index: number, commit: () => void) => void;
const duration = 200;

type ListProps = {
  listRef: RefObject<HTMLDivElement | null>;
  count: number;
  estimatedHeight: number;
  children: (index: number, remove: Remove) => ReactElement;
  empty?: ReactNode;
};

export function AnimatedCardList(props: ListProps) {
  return props.count > 48 ? <VirtualCardList {...props} /> : <ShortCardList {...props} />;
}

function removeImmediately(_index: number, commit: () => void) { commit(); }

const VirtualCard = memo(function VirtualCard({ index, render }: { index: number; render: ListProps["children"] }) {
  return render(index, removeImmediately);
});

function VirtualCardList({ listRef, count, estimatedHeight, children }: ListProps) {
  const [focused, setFocused] = useState<number | null>(null);
  const rangeExtractor = useCallback((range: Range) => {
    // Keep keyboard focus alive while scrolling, and the last row available for Add.
    const indices = new Set(defaultRangeExtractor(range));
    indices.add(range.count - 1);
    if (focused !== null && focused < range.count) indices.add(focused);
    return [...indices].sort((a, b) => a - b);
  }, [focused]);
  const list = useVirtualizer<HTMLDivElement, HTMLDivElement>({
    count, getScrollElement: () => listRef.current, estimateSize: () => estimatedHeight,
    initialRect: { width: 0, height: 544 }, overscan: 5, rangeExtractor,
  });

  return <div ref={listRef} className={`${styles.list} ${styles.virtualList} appScrollbar`}
    onFocusCapture={event => {
      const row = (event.target as HTMLElement).closest<HTMLElement>("[data-index]");
      if (row) setFocused(Number(row.dataset.index));
    }}
    onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null); }}>
    <div className={styles.virtualSpace} style={{ height: list.getTotalSize() }}>
      {list.getVirtualItems().map(item => <div key={item.key} data-index={item.index}
        ref={list.measureElement} className={styles.virtualRow} style={{ transform: `translateY(${item.start}px)` }}>
        <VirtualCard index={item.index} render={children} />
      </div>)}
    </div>
  </div>;
}

function ShortCardList({ listRef, count, children, empty }: ListProps) {
  const [exits, setExits] = useState<Exit[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Set<number>());
  useEffect(() => {
    const active = timers.current;
    return () => active.forEach(timer => window.clearTimeout(timer));
  }, []);

  const cards = Array.from({ length: count }, (_, index) => children(index, remove));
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
