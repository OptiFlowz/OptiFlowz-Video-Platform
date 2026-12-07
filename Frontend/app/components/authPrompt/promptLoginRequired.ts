"use client";

export const LOGIN_REQUIRED_EVENT = "app:login-required";

export type LoginPromptDetail = {
  returnTo?: string;
};

/** Open the centered account-required modal from any guest interaction. */
export function promptLoginRequired(returnTo?: string) {
  if (typeof window === "undefined") return;
  const fallback = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.dispatchEvent(
    new window.CustomEvent<LoginPromptDetail>(LOGIN_REQUIRED_EVENT, {
      detail: { returnTo: returnTo ?? fallback },
    }),
  );
}
