import { safeRedirect } from "./safeRedirect";
import type { AuthFetchT } from "../types";

const SESSION_EVENT = "optiflowz-session-change";

let cachedSessionRaw: string | null = null;
let cachedLocalRaw: string | null = null;
let cachedStoredUser: AuthFetchT | null = null;
let hasSessionCache = false;

function parseStoredSession(raw: string | null): AuthFetchT | null {
  if (!raw) return null;
  try {
    const session = JSON.parse(raw);
    if (typeof session?.token === "string" && session.token && session.user && typeof session.user === "object") {
      return session as AuthFetchT;
    }
  } catch { /* Ignore invalid or obsolete stored sessions. */ }
  return null;
}

function invalidateSessionCache() {
  hasSessionCache = false;
  cachedSessionRaw = null;
  cachedLocalRaw = null;
  cachedStoredUser = null;
}

export function getStoredUser(): AuthFetchT | null {
  if (typeof window === "undefined") return null;
  const sessionRaw = sessionStorage.getItem("user");
  const localRaw = localStorage.getItem("user");
  if (hasSessionCache && sessionRaw === cachedSessionRaw && localRaw === cachedLocalRaw) {
    return cachedStoredUser;
  }
  const parsed = parseStoredSession(sessionRaw) ?? parseStoredSession(localRaw);
  cachedSessionRaw = sessionRaw;
  cachedLocalRaw = localRaw;
  cachedStoredUser = parsed;
  hasSessionCache = true;
  return parsed;
}

export const getToken = (): string | null => getStoredUser()?.token ?? null;

export function saveSession(session: AuthFetchT, remember: boolean) {
  if (!session.token) return;
  localStorage.removeItem("user");
  sessionStorage.removeItem("user");
  localStorage.setItem("rememberMe", String(remember));
  (remember ? localStorage : sessionStorage).setItem("user", JSON.stringify(session));
  invalidateSessionCache();
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function clearSession() {
  localStorage.removeItem("user");
  sessionStorage.removeItem("user");
  localStorage.removeItem("rememberMe");
  localStorage.removeItem("optiflowzQuizReturnPath");
  invalidateSessionCache();
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function updateStoredProfile(user: AuthFetchT["user"], expectedToken: string) {
  const session = getStoredUser();
  if (!session || session.token !== expectedToken) return;
  let storage = localStorage;
  try {
    if (JSON.parse(sessionStorage.getItem("user") ?? "null")?.token === expectedToken) storage = sessionStorage;
  } catch { /* The valid session was found in localStorage. */ }
  storage.setItem("user", JSON.stringify({ ...session, user }));
  invalidateSessionCache();
}

export function subscribeToSession(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === "user" || event.key === null) onChange();
  };
  window.addEventListener(SESSION_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SESSION_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

let redirectingToLogin = false;
export const isRedirectingToLogin = () => redirectingToLogin;

/** Hide the outgoing page before clearing its session and navigating. */
export function redirectToLogin(returnTo?: string) {
  if (typeof window === "undefined" || redirectingToLogin) return;
  redirectingToLogin = true;
  // clearSession notifies SessionBoundary of both changes in a single snapshot.
  clearSession();
  const target = returnTo ? `/login?redirect=${encodeURIComponent(safeRedirect(returnTo))}` : "/login";
  window.location.replace(target);
}
