import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import "./expandableDescription.css";

type Props = {
    children: ReactNode;
    className: string;
    buttonClassName: string;
    more: string;
    less: string;
    icon?: ReactNode;
    collapsedCount?: number;
};

// Keep the rows laid out while animating the viewport, including during collapse.
export default function ExpandableRows({ children, className, buttonClassName, more, less, icon, collapsedCount }: Props) {
    const id = useId();
    const content = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const [sizes, setSizes] = useState({ collapsed: 0, full: 0 });

    useLayoutEffect(() => {
        const grid = content.current;
        if (!grid) return;
        const measure = () => {
            const items = Array.from(grid.children) as HTMLElement[];
            const top = grid.getBoundingClientRect().top;
            const firstTop = items[0]?.offsetTop;
            let collapsed = 0;
            let overflow = false;
            items.forEach((item, index) => {
                const visible = collapsedCount === undefined ? item.offsetTop === firstTop : index < collapsedCount;
                item.inert = !open && !visible;
                if (visible) collapsed = Math.max(collapsed, item.getBoundingClientRect().bottom - top);
                else overflow = true;
            });
            const full = grid.getBoundingClientRect().height;
            if (!overflow) collapsed = full;
            setSizes(prev => prev.collapsed === collapsed && prev.full === full ? prev : { collapsed, full });
        };
        measure();
        if (typeof ResizeObserver === "undefined") {
            window.addEventListener("resize", measure);
            return () => window.removeEventListener("resize", measure);
        }
        const observer = new ResizeObserver(measure);
        observer.observe(grid);
        return () => observer.disconnect();
    }, [children, collapsedCount, open]);

    return <>
        <div id={id} className="expandableRowsViewport" style={{ height: sizes.full ? (open ? sizes.full : sizes.collapsed) : undefined }}>
            <div ref={content} className={className}>{children}</div>
        </div>
        {sizes.full > sizes.collapsed + 1 && <button type="button"
            className={buttonClassName + (open ? " isExpanded" : "")} aria-controls={id}
            aria-label={icon ? (open ? less : more) : undefined} aria-expanded={open}
            onClick={() => setOpen(value => !value)}>{icon ?? (open ? less : more)}</button>}
    </>;
}
