import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { CheckSVG } from "~/constants";

export type CustomSelectOption = {
  value: string | number;
  label: string;
  disabled?: boolean;
  hidden?: boolean;
  completionLabel?: string | null;
};

type CustomSelectProps = {
  value: string | number;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  id?: string;
  name?: string;
  disabled?: boolean;
  rootClassName?: string;
  triggerClassName?: string;
  leadingContent?: ReactNode;
  valueContent?: ReactNode;
  typeAhead?: boolean;
  placement?: "auto" | "top" | "bottom";
};

const MAX_MENU_HEIGHT = 280;
const VIEWPORT_MARGIN = 12;

function CustomSelect({
  value,
  options: allOptions,
  onChange,
  ariaLabel,
  id,
  name,
  disabled = false,
  rootClassName = "",
  triggerClassName = "",
  leadingContent,
  valueContent,
  typeAhead = true,
  placement = "auto",
}: CustomSelectProps) {
  const [open, setOpen] = useState(false);
  const initialFocus = useRef(0);
  const [openUpward, setOpenUpward] = useState(placement === "top");
  const scrollerRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const typeAheadRef = useRef({ text: "", lastTypedAt: 0 });
  const generatedId = useId();
  const listboxId = `${generatedId}-listbox`;
  const stringValue = String(value);
  const options = useMemo(() => allOptions.filter((option) => !option.hidden), [allOptions]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => String(option.value) === stringValue),
  );
  const firstEnabledIndex = Math.max(0, options.findIndex((option) => !option.disabled));
  const selectedOption = allOptions.find((option) => String(option.value) === stringValue) ?? options[selectedIndex];

  // Opening and positioning the menu leave even a long language list untouched.
  const optionButtons = useMemo(() => {
    if (!open) return null;
    return options.map((option, index) => {
      const selected = String(option.value) === stringValue;
      return (
        <button
          key={`${option.value}-${index}`}
          ref={(node) => {
            optionRefs.current[index] = node;
          }}
          type="button"
          role="option"
          aria-selected={selected}
          data-option-index={index}
          disabled={option.disabled}
          className={`customSelectOption ${selected ? "isSelected" : ""}`}
        >
          <span>{option.label}</span>
          {option.completionLabel && (
            <span className="customSelectCompletion" role="img" aria-label={option.completionLabel} title={option.completionLabel}>
              {CheckSVG}
            </span>
          )}
          {selected && option.completionLabel === undefined ? (
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="m4.5 10.5 3.4 3.4 7.6-7.8" />
            </svg>
          ) : null}
        </button>
      );
    });
  }, [open, options, stringValue]);

  const prepareMenu = () => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;

    const viewport = window.visualViewport;
    let top = viewport?.offsetTop ?? 0;
    let bottom = top + (viewport?.height ?? window.innerHeight);
    let leftBound = (viewport?.offsetLeft ?? 0) + VIEWPORT_MARGIN;
    let rightBound = (viewport?.offsetLeft ?? 0)
      + (viewport?.width ?? document.documentElement.clientWidth) - VIEWPORT_MARGIN;
    // A popup's scrollable body can end well before the viewport does.
    for (let parent = rootRef.current?.parentElement; parent; parent = parent.parentElement) {
      const style = window.getComputedStyle(parent);
      if (!/(auto|scroll|hidden|clip)/.test(style.overflowX + " " + style.overflowY)) continue;
      const bounds = parent.getBoundingClientRect();
      if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) {
        top = Math.max(top, bounds.top + parent.clientTop);
        bottom = Math.min(bottom, bounds.top + parent.clientTop + parent.clientHeight);
      }
      if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
        leftBound = Math.max(leftBound, bounds.left + parent.clientLeft);
        rightBound = Math.min(rightBound, bounds.left + parent.clientLeft + parent.clientWidth);
      }
    }
    const spaceBelow = Math.max(0, bottom - rect.bottom - VIEWPORT_MARGIN);
    const spaceAbove = Math.max(0, rect.top - top - VIEWPORT_MARGIN);
    const shouldOpenUpward = placement === "top" || (placement === "auto" && spaceBelow < MAX_MENU_HEIGHT && spaceAbove > spaceBelow);
    const availableSpace = shouldOpenUpward ? spaceAbove : spaceBelow;

    const menu = menuRef.current;
    if (menu) {
      menu.style.maxWidth = `${Math.max(0, rightBound - leftBound)}px`;

      // Clamp the menu to the nearest clipping ancestor.
      const width = menu.offsetWidth;
      let left = rect.right - width;
      if (left < leftBound) left = rect.left;
      left = Math.max(leftBound, Math.min(left, rightBound - width));
      menu.style.left = `${left - rect.left - (rootRef.current?.clientLeft ?? 0)}px`;
      menu.style.right = "auto";
    }

    setOpenUpward(shouldOpenUpward);
    const menuStyle = menu ? window.getComputedStyle(menu) : null;
    const menuFrameHeight = menuStyle
      ? [menuStyle.paddingTop, menuStyle.paddingBottom, menuStyle.borderTopWidth, menuStyle.borderBottomWidth]
        .reduce((sum, size) => sum + (parseFloat(size) || 0), 0)
      : 0;
    if (scrollerRef.current) {
      scrollerRef.current.style.maxHeight = `${Math.max(0, Math.min(MAX_MENU_HEIGHT, availableSpace - menuFrameHeight))}px`;
    }
  };

  const openMenu = (index = selectedIndex) => {
    if (disabled || options.length === 0) return;
    typeAheadRef.current = { text: "", lastTypedAt: 0 };
    initialFocus.current = options[index]?.disabled ? firstEnabledIndex : index;
    setOpen(true);
  };

  const closeMenu = (restoreFocus = false) => {
    typeAheadRef.current = { text: "", lastTypedAt: 0 };
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus({ preventScroll: true });
  };

  // Closed menus have no layout box. Measure after opening, before the browser
  // paints, so placement never adds a temporary scroll area to a popup.
  useLayoutEffect(() => {
    if (open) prepareMenu();
  }, [open, placement, options.length]);

  useLayoutEffect(() => {
    if (open) focusOption(initialFocus.current);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) closeMenu();
    };
    let frame = 0;
    const handleViewportChange = () => {
      if (!frame) frame = window.requestAnimationFrame(() => { frame = 0; prepareMenu(); });
    };
    const handleScroll = (event: Event) => {
      // Scrolling the option list or an unrelated editor does not move the trigger.
      if (!(event.target instanceof window.Element) || event.target.contains(rootRef.current)) handleViewportChange();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleScroll, true);
    window.visualViewport?.addEventListener("resize", handleViewportChange);
    window.visualViewport?.addEventListener("scroll", handleViewportChange);
    const observer = new ResizeObserver(handleViewportChange);
    if (rootRef.current) observer.observe(rootRef.current);
    if (menuRef.current) observer.observe(menuRef.current);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.visualViewport?.removeEventListener("resize", handleViewportChange);
      window.visualViewport?.removeEventListener("scroll", handleViewportChange);
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [open]);

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  const findEnabledIndex = (startIndex: number, direction: 1 | -1) => {
    let nextIndex = startIndex;
    for (let step = 0; step < options.length; step += 1) {
      nextIndex = (nextIndex + direction + options.length) % options.length;
      if (!options[nextIndex]?.disabled) return nextIndex;
    }
    return startIndex;
  };

  const focusOption = (index: number) => {
    const option = optionRefs.current[index], scroller = option?.parentElement;
    option?.focus({ preventScroll: true });
    // Keep keyboard navigation inside the menu without scrolling the popup body.
    if (option && scroller) {
      const top = option.offsetTop - scroller.offsetTop;
      if (top < scroller.scrollTop) scroller.scrollTop = top;
      else if (top + option.offsetHeight > scroller.scrollTop + scroller.clientHeight) {
        scroller.scrollTop = top + option.offsetHeight - scroller.clientHeight;
      }
    }
  };

  const focusMatchingOption = (key: string, currentIndex: number) => {
    const now = Date.now();
    const previous = typeAheadRef.current;
    const text = (now - previous.lastTypedAt < 800 ? previous.text : "") + key.toLowerCase();
    typeAheadRef.current = { text, lastTypedAt: now };

    // Repeated letters cycle through matches; a prefix such as "spa" finds Spanish.
    const repeated = [...text].every((character) => character === text[0]);
    const prefix = repeated ? text[0] : text;
    const start = repeated ? currentIndex + 1 : currentIndex;
    for (let offset = 0; offset < options.length; offset += 1) {
      const index = (start + offset) % options.length;
      const option = options[index];
      if (!option.disabled && option.label.toLowerCase().startsWith(prefix)) {
        focusOption(index);
        break;
      }
    }
  };

  const selectOption = (option: CustomSelectOption) => {
    if (option.disabled) return;
    onChange(String(option.value));
    closeMenu(true);
  };

  return (
    <div ref={rootRef} className={`customSelect ${rootClassName} ${open ? "isOpen" : ""}`}>
      {name ? <input type="hidden" name={name} value={stringValue} /> : null}
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className={`customSelectTrigger ${triggerClassName}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            openMenu();
          } else if (event.key === "Escape" && open) {
            event.preventDefault();
            closeMenu(true);
          }
        }}
      >
        {leadingContent ? <span className="customSelectLeading">{leadingContent}</span> : null}
        {valueContent ?? <span className="customSelectValue">{selectedOption?.label ?? stringValue}</span>}
        <span className="customSelectChevron" aria-hidden="true">
          <svg viewBox="0 0 16 16">
            <path d="m3.75 6 4.25 4 4.25-4" />
          </svg>
        </span>
      </button>

      {open && (
        <div
          ref={menuRef}
          className={`customSelectMenu ${openUpward ? "opensUpward" : ""}`}
        >
          <div
            id={listboxId}
            className="customSelectMenuScroll"
            role="listbox"
            aria-label={ariaLabel}
            ref={scrollerRef}
            onClick={event => {
              const button = (event.target as Element).closest<HTMLButtonElement>("[data-option-index]");
              if (button) selectOption(options[Number(button.dataset.optionIndex)]);
            }}
            onKeyDown={event => {
              const button = (event.target as Element).closest<HTMLButtonElement>("[data-option-index]");
              if (!button) return;
              const index = Number(button.dataset.optionIndex);
              const option = options[index];
              if (typeAhead && event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                focusMatchingOption(event.key, index);
                return;
              }
              if (event.key !== "Shift") typeAheadRef.current = { text: "", lastTypedAt: 0 };
              if (event.key === "ArrowDown") {
                event.preventDefault();
                focusOption(findEnabledIndex(index, 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                focusOption(findEnabledIndex(index, -1));
              } else if (event.key === "Home") {
                event.preventDefault();
                focusOption(firstEnabledIndex);
              } else if (event.key === "End") {
                event.preventDefault();
                const lastEnabled = [...options].reverse().findIndex((item) => !item.disabled);
                focusOption(lastEnabled < 0 ? firstEnabledIndex : options.length - 1 - lastEnabled);
              } else if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                selectOption(option);
              } else if (event.key === "Escape") {
                event.preventDefault();
                closeMenu(true);
              } else if (event.key === "Tab") {
                closeMenu();
              }
            }}
          >
            {optionButtons}
          </div>
        </div>
      )}
    </div>
  );
}

export default CustomSelect;
