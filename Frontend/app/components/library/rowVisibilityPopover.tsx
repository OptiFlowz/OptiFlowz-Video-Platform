import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { PrivateSVG, PublicSVG } from "~/constants";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { usePopupPresence } from "~/hooks/usePopupPresence";
import { useI18n } from "~/i18n";

export type VisibilityValue = "public" | "private";

const RADIO_CLASS =
  "appearance-none rounded-full! p-3! border! border-(--border1)! cursor-pointer bg-(--background2) checked:bg-(--accentOrange)! transition-colors relative checked:after:content-['✓'] checked:after:absolute checked:after:text-(--text1) checked:after:text-sm checked:after:left-1/2 checked:after:top-1/2 checked:after:-translate-x-1/2 checked:after:-translate-y-1/2";

function RowVisibilityDialog({
  id,
  initialValue,
  open,
  visible,
  triggerRef,
  onClose,
  onSave,
}: {
  id: string;
  initialValue: VisibilityValue;
  open: boolean;
  visible: boolean;
  triggerRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onSave: (next: VisibilityValue) => Promise<void> | void;
}) {
  const { t } = useI18n();
  const isMobileViewport = useMediaQuery("(max-width: 768px)");
  const [draft, setDraft] = useState<VisibilityValue>(initialValue);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [popupStyle, setPopupStyle] = useState<CSSProperties>({});

  useEffect(() => {
    setDraft(initialValue);
  }, [initialValue, open]);

  const positionPopup = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const popupWidth = 224;
    const gap = 8;
    const viewportPadding = 12;

    let left = rect.left;
    if (left + popupWidth > window.innerWidth - viewportPadding) {
      left = window.innerWidth - popupWidth - viewportPadding;
    }
    if (left < viewportPadding) left = viewportPadding;

    let top = rect.bottom + gap;
    const estimatedPopupHeight = popupRef.current?.offsetHeight ?? 170;
    if (top + estimatedPopupHeight > window.innerHeight - viewportPadding) {
      top = Math.max(viewportPadding, rect.top - estimatedPopupHeight - gap);
    }

    setPopupStyle({ position: "fixed", top, left, width: popupWidth });
  }, [triggerRef]);

  useEffect(() => {
    if (!open) return;

    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!triggerRef.current) return;
      if (!triggerRef.current.contains(target) && !popupRef.current?.contains(target)) {
        onClose();
      }
    };

    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open, onClose, triggerRef]);

  useLayoutEffect(() => {
    if (isMobileViewport) return;
    positionPopup();
    window.addEventListener("resize", positionPopup);
    window.addEventListener("scroll", positionPopup, true);
    return () => {
      window.removeEventListener("resize", positionPopup);
      window.removeEventListener("scroll", positionPopup, true);
    };
  }, [isMobileViewport, positionPopup]);

  const handleCancel = (e: ReactMouseEvent) => {
    e.stopPropagation();
    onClose();
  };

  const handleSave = async (e: ReactMouseEvent) => {
    e.stopPropagation();
    await onSave(draft);
    onClose();
  };

  if (typeof document === "undefined") return null;

  const radioGroup = (
    <>
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="radio"
          name={`visibility-${id}`}
          value="public"
          checked={draft === "public"}
          onChange={() => setDraft("public")}
          className={RADIO_CLASS}
        />
        <span className="visibilityOptionIcon">{PublicSVG}</span>
        {t("adminPublic")}
      </label>
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="radio"
          name={`visibility-${id}`}
          value="private"
          checked={draft === "private"}
          onChange={() => setDraft("private")}
          className={RADIO_CLASS}
        />
        <span className="visibilityOptionIcon">{PrivateSVG}</span>
        {t("adminPrivate")}
      </label>
    </>
  );

  return createPortal(
    isMobileViewport ? (
      <div
        className={`fixed inset-0 z-100 flex items-end justify-center popupMotionLayer ${visible ? "isOpen" : ""}`}
        inert={!open}
        onClick={onClose}
      >
        <div className="absolute inset-0 bg-(--seethroughtBlack)" />
        <div
          className={`rowVisibilitySheet relative w-full max-w-lg rounded-t-3xl bg-(--background1) pb-safe popupMotionPanel ${visible ? "isOpen" : ""}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex justify-center py-3">
            <div className="h-1 w-10 rounded-full bg-(--border1)" />
          </div>
          <div className="px-4 pb-2">
            <h3 className="text-base font-semibold">{t("adminChangeVisibility")}</h3>
          </div>
          <div className="flex flex-col gap-2 px-4 py-2">{radioGroup}</div>
          <div className="px-4 pb-4 pt-2 flex gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="flex-1 rounded-full border border-(--border1) bg-(--background2) py-3 font-medium hover:bg-(--background3) transition-colors cursor-pointer"
            >
              {t("adminCancel")}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 rounded-full text-(--text1) bg-(--accentBlue) hover:bg-(--accentBlue2) py-3 font-medium transition-colors cursor-pointer"
            >
              {t("adminSave")}
            </button>
          </div>
        </div>
      </div>
    ) : (
      <div
        ref={popupRef}
        role="dialog"
        aria-label={t("adminChangeVisibility")}
        style={popupStyle}
        className={`rowVisibilityPopup z-50 border! border-(--border1)! rounded-2xl bg-(--background1) p-3 shadow-2xl shadow-(color:--seethroughtBlack) popupMotionPanel ${visible ? "isOpen" : ""}`}
        inert={!open}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col gap-2">{radioGroup}</div>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-full border border-(--border1) duration-200 bg-(--background2) hover:bg-(--background3) px-4 py-1.5 text-sm cursor-pointer"
          >
            {t("adminCancel")}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-full text-(--text1) bg-(--accentBlue) duration-200 hover:bg-(--accentBlue2) px-4 py-1.5 text-sm cursor-pointer"
          >
            {t("adminSave")}
          </button>
        </div>
      </div>
    ),
    document.body,
  );
}

export const RowVisibilityPopover = memo(function RowVisibilityPopover({
  id,
  value,
  onSave,
}: {
  id: string;
  value: VisibilityValue;
  onSave: (next: VisibilityValue) => Promise<void> | void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const presence = usePopupPresence(open);
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);

  return (
    <div className="relative inline-block" ref={triggerRef}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={`visibility ${value === "public" ? "public" : "private"}`}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        {value === "public" ? PublicSVG : PrivateSVG}
        &nbsp;{value === "public" ? t("adminPublic") : t("adminPrivate")}
      </button>

      {presence.mounted && (
        <RowVisibilityDialog
          id={id}
          initialValue={value}
          open={open}
          visible={presence.visible}
          triggerRef={triggerRef}
          onClose={close}
          onSave={onSave}
        />
      )}
    </div>
  );
});
