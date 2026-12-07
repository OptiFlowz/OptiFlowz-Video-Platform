"use client";

import { useNavigate } from "react-router";
import { fetchFn } from "~/API";
import { getToken } from "~/auth/session";
import { promptLoginRequired } from "~/components/authPrompt/promptLoginRequired";

type NavigatorLike = {
  back: () => void;
  replace: (to: string) => void;
};

const pendingProbes = new Set<string>();

const fallbackNavigate = (to: string) => {
  if (typeof window !== "undefined") window.location.assign(to);
};

export const useSafeNavigate: () => (to: string) => void =
  typeof useNavigate === "function"
    ? () => {
        const nav = useNavigate();
        return (to: string) => nav(to);
      }
    : () => fallbackNavigate;

/** Return to the previous in-app page (or home) and open the centered account-required modal. */
export function leaveGatedRouteForLoginPrompt(navigator: NavigatorLike, returnTo?: string) {
  if (typeof window === "undefined") return;
  const target = returnTo ?? `${window.location.pathname}${window.location.search}${window.location.hash}`;
  promptLoginRequired(target);
  const historyIdx = (window.history.state as { idx?: number } | null)?.idx;
  if (typeof historyIdx === "number" && historyIdx > 0) {
    navigator.back();
  } else {
    navigator.replace("/");
  }
}

export function isGuestAuthError(error: unknown): boolean {
  const status = Number((error as { status?: number } | null)?.status);
  return (status === 401 || status === 403) && !getToken();
}

/**
 * Probe a backend endpoint before navigating when the viewer is logged out.
 * - 2xx: navigates immediately with no popup (automatically supports routes switched to optionalAuth).
 * - 401/403: stays on the current page and opens the login modal with zero page flash.
 * - Other errors (404/5xx/network): navigates so the destination renders its normal error state.
 */
export async function navigateOrPromptOnAuthError({
  apiRoute,
  targetHref,
  navigate,
  onNavigate,
}: {
  apiRoute: string;
  targetHref: string;
  navigate: (to: string) => void;
  onNavigate?: () => void;
}) {
  if (getToken()) {
    onNavigate?.();
    navigate(targetHref);
    return;
  }
  if (pendingProbes.has(apiRoute)) return;
  pendingProbes.add(apiRoute);
  try {
    await fetchFn<unknown>({
      route: apiRoute,
      options: { method: "GET" },
      handleUnauthorizedLocally: true,
    });
    onNavigate?.();
    navigate(targetHref);
  } catch (error) {
    if (isGuestAuthError(error)) {
      promptLoginRequired(targetHref);
      return;
    }
    onNavigate?.();
    navigate(targetHref);
  } finally {
    pendingProbes.delete(apiRoute);
  }
}
