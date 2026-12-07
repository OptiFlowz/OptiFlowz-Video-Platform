"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { safeRedirect } from "~/auth/safeRedirect";
import { getToken, subscribeToSession } from "~/auth/session";
import { BRAND_NAME, LOGIN_BACKGROUND_IMAGE, LOGO } from "~/changeables";
import { CloseSVG } from "~/constants";
import { useI18n } from "~/i18n";
import { LOGIN_REQUIRED_EVENT, promptLoginRequired, type LoginPromptDetail } from "./promptLoginRequired";
import styles from "./loginRequiredModal.module.css";

export { promptLoginRequired };

export function LoginRequiredHost() {
  const { t } = useI18n();
  const titleId = useId();
  const descId = useId();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [returnTo, setReturnTo] = useState("/");
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    const handleOpen = (event: Event) => {
      if (getToken()) return;
      const detail = (event as CustomEvent<LoginPromptDetail>).detail;
      const fallback = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setReturnTo(safeRedirect(detail?.returnTo ?? fallback));
      setOpen(true);
    };
    window.addEventListener(LOGIN_REQUIRED_EVENT, handleOpen);
    const unsubscribe = subscribeToSession(() => {
      if (getToken()) setOpen(false);
    });
    return () => {
      window.removeEventListener(LOGIN_REQUIRED_EVENT, handleOpen);
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  useEffect(() => {
    if (!open || !panel) return;
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        setVisible(true);
        panel.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
      });
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, panel, close]);

  useEffect(() => {
    if (!open) setVisible(false);
  }, [open]);

  useEffect(() => {
    if (open || !mounted || visible || !panel) return;
    let finished = false;
    const finish = () => {
      if (finished || openRef.current) return;
      finished = true;
      setMounted(false);
      previousFocusRef.current?.focus({ preventScroll: true });
      previousFocusRef.current = null;
    };
    const transitionEnd = (event: TransitionEvent) => {
      if (event.target === panel && event.propertyName === "opacity") finish();
    };
    panel.addEventListener("transitionend", transitionEnd);
    const style = window.getComputedStyle(panel);
    const time = (value: string) => (parseFloat(value) || 0) * (value.trim().endsWith("ms") ? 1 : 1000);
    const delays = style.transitionDelay.split(",").map(time);
    const duration = style.transitionDuration
      ? Math.max(...style.transitionDuration.split(",").map((value, index) => time(value) + delays[index % delays.length]))
      : 200;
    const timer = window.setTimeout(finish, duration === 0 ? 0 : duration + 50);
    return () => {
      window.clearTimeout(timer);
      panel.removeEventListener("transitionend", transitionEnd);
    };
  }, [open, mounted, visible, panel]);

  if (!mounted || typeof document === "undefined") return null;

  const loginHref = returnTo && returnTo !== "/login"
    ? `/login?redirect=${encodeURIComponent(returnTo)}`
    : "/login";

  return createPortal(
    <div
      className={`${styles.backdrop} popupMotionLayer ${visible ? "opacity-100" : "opacity-0"}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onMouseDown={open ? close : undefined}
    >
      <div className={styles.scrim} aria-hidden="true" />
      <div
        ref={setPanel}
        className={`${styles.dialog} popupMotionPanel ${visible ? "isOpen" : ""}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className={styles.visualPanel} aria-hidden="true">
          <img className={styles.visualBackground} src={LOGIN_BACKGROUND_IMAGE} alt="" />
          <div className={styles.logoCard}>
            <img className={styles.logoMark} src={LOGO} alt="" />
            <span className={styles.logoText}>
              <span className={styles.brandName}>{BRAND_NAME}</span>
              <span className={styles.platformName}>{t("appName")}</span>
            </span>
          </div>
        </div>

        <div className={styles.contentPanel}>
          <div className={styles.headerRow}>
            <div className={styles.headingGroup}>
              <h2 id={titleId} className={styles.title}>{t("loginRequiredTitle")}</h2>
              <p id={descId} className={styles.subtitle}>{t("loginRequiredMessage")}</p>
            </div>
            <button
              type="button"
              className={styles.closeButton}
              aria-label={t("close")}
              onClick={open ? close : undefined}
            >
              {CloseSVG}
            </button>
          </div>

          <div className={styles.actions}>
            <Link to={loginHref} className={styles.primaryAction} onClick={close}>
              {t("login")}
            </Link>
            <button
              type="button"
              className={styles.secondaryAction}
              onClick={open ? close : undefined}
            >
              {t("cancel")}
            </button>
          </div>

          <p className={styles.legal}>
            {t("loginRequiredTermsPrefix")}{" "}
            <Link to="/termsOfUse" onClick={close}>{t("termsOfUse")}</Link>{" "}
            {t("loginRequiredTermsAnd")}{" "}
            <Link to="/privacyPolicy" onClick={close}>{t("privacyPolicy")}</Link>
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
