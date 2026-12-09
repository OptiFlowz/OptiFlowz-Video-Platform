"use client";

import NextLink from "next/link";
import { useParams as useNextParams, usePathname, useRouter, useSearchParams as useNextSearchParams } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import { forwardRef, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

type NavigationState = "idle" | "loading" | "submitting";
type OnNavigateEventHandler = (event: { preventDefault: () => void }) => void;

let navigationState: NavigationState = "idle";
let navigationTimeout: ReturnType<typeof setTimeout> | null = null;
const navigationListeners = new Set<() => void>();

function subscribeNavigation(listener: () => void) {
  navigationListeners.add(listener);
  return () => {
    navigationListeners.delete(listener);
  };
}

function getNavigationState() {
  return navigationState;
}

function getServerNavigationState(): NavigationState {
  return "idle";
}

function setNavigationState(next: NavigationState) {
  if (navigationTimeout) {
    clearTimeout(navigationTimeout);
    navigationTimeout = null;
  }
  if (next === "loading") {
    // Safety reset if a navigation is cancelled or fails without changing pathname.
    navigationTimeout = setTimeout(() => setNavigationState("idle"), 15000);
  }
  if (navigationState === next) return;
  navigationState = next;
  navigationListeners.forEach((listener) => listener());
}

function normalizePathname(value: string) {
  return value.replace(/\/+$/, "") || "/";
}

function startNavigation(href: string) {
  if (typeof window === "undefined") return;
  try {
    const target = new URL(href, window.location.href);
    if (target.origin !== window.location.origin) return;
    if (normalizePathname(target.pathname) === normalizePathname(window.location.pathname)) {
      setNavigationState("idle");
      return;
    }
  } catch {
    return;
  }
  setNavigationState("loading");
}

type LinkProps = Omit<ComponentProps<"a">, "href"> & {
  to: string;
  prefetch?: boolean;
  preventScrollReset?: boolean;
  replace?: boolean;
  onNavigate?: OnNavigateEventHandler;
};

type NavLinkProps = Omit<LinkProps, "className" | "children"> & {
  children?: ReactNode | ((props: { isActive: boolean }) => ReactNode);
  className?: string | ((props: { isActive: boolean }) => string);
  end?: boolean;
};

function isExternalHref(href: string) {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href);
}

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link(
  { to, children, prefetch, preventScrollReset, replace, onNavigate, ...props },
  ref,
) {
  if (isExternalHref(to)) {
    return (
      <a ref={ref} href={to} {...props}>
        {children}
      </a>
    );
  }

  return (
    <NextLink
      ref={ref}
      href={to}
      prefetch={prefetch}
      replace={replace}
      onNavigate={(event) => {
        let prevented = false;
        onNavigate?.({
          preventDefault: () => {
            prevented = true;
            event.preventDefault();
          },
        });
        if (!prevented) startNavigation(to);
      }}
      {...props}
    >
      {children}
    </NextLink>
  );
});

export function NavLink({ to, className, children, end, ...props }: NavLinkProps) {
  const pathname = usePathname();
  // Query parameters choose a tab without changing the active navigation page.
  const targetPathname = to.split(/[?#]/, 1)[0] || pathname;
  const isActive = end ? pathname === targetPathname : pathname === targetPathname || pathname.startsWith(`${targetPathname}/`);
  const resolvedClassName = typeof className === "function" ? className({ isActive }) : className;
  const resolvedChildren = typeof children === "function" ? children({ isActive }) : children;

  return (
    <Link to={to} className={resolvedClassName} aria-current={isActive ? "page" : undefined} {...props}>
      {resolvedChildren}
    </Link>
  );
}

export function useNavigate() {
  const router = useRouter();

  return useCallback(
    (
      to:
        | string
        | number
        | {
            pathname?: string;
            search?: string;
            hash?: string;
          },
      options?: { replace?: boolean; preventScrollReset?: boolean; shallow?: boolean },
    ) => {
      if (typeof to === "number") {
        if (to < 0) {
          router.back();
        }
        return;
      }

      const href =
        typeof to === "string"
          ? to
          : `${to.pathname ?? ""}${to.search ?? ""}${to.hash ?? ""}`;

      // Only opt in for URL-driven views within the same mounted page. Next's
      // native History integration updates usePathname and preserves Back/Forward
      // without fetching a new server component tree or remounting the page.
      if (options?.shallow) {
        if (options.replace) window.history.replaceState(null, "", href);
        else window.history.pushState(null, "", href);
        return;
      }

      startNavigation(href);

      if (options?.replace) {
        router.replace(href, { scroll: !options?.preventScrollReset });
        return;
      }

      router.push(href, { scroll: !options?.preventScrollReset });
    },
    [router],
  );
}

export function useLocation() {
  const pathname = usePathname();
  const searchParams = useNextSearchParams();
  const [hash, setHash] = useState("");

  useEffect(() => {
    const updateHash = () => setHash(window.location.hash);

    updateHash();
    window.addEventListener("hashchange", updateHash);

    return () => window.removeEventListener("hashchange", updateHash);
  }, [pathname, searchParams]);

  const search = searchParams.toString();

  return useMemo(
    () => ({
      pathname,
      search: search ? `?${search}` : "",
      hash,
      key: `${pathname}${search}${hash}`,
      state: null,
    }),
    [hash, pathname, search],
  );
}

export function useParams<T extends Record<string, string | undefined> = Record<string, string | undefined>>() {
  const params = useNextParams<Record<string, string | string[] | undefined>>();
  const pathname = usePathname();

  return useMemo(() => {
    const normalized: Record<string, string | undefined> = {};

    for (const [key, value] of Object.entries(params)) {
      if (Array.isArray(value)) {
        normalized[key] = value.join("/");
      } else {
        normalized[key] = value;
      }
    }

    // Read the encoded URL for search terms so refresh and client navigation
    // decode exactly once, including literal searches such as "%20" or "100%".
    if (pathname.startsWith("/search/")) {
      const term = pathname.slice("/search/".length);
      try {
        normalized.searchValue = decodeURIComponent(term);
      } catch {
        normalized.searchValue = term;
      }
    }

    return normalized as T;
  }, [params, pathname]);
}

export function useSearchParams() {
  return [useNextSearchParams()] as const;
}

export function useNavigation() {
  const pathname = usePathname();
  const state = useSyncExternalStore(subscribeNavigation, getNavigationState, getServerNavigationState);
  const previousPathnameRef = useRef(pathname);

  useEffect(() => {
    if (previousPathnameRef.current !== pathname) {
      previousPathnameRef.current = pathname;
      setNavigationState("idle");
    }
  }, [pathname]);

  useEffect(() => {
    const onPopState = () => setNavigationState("idle");
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return useMemo(() => ({ state }), [state]);
}

export function Outlet() {
  return null;
}

export function Links() {
  return null;
}

export function Meta() {
  return null;
}

export function Scripts() {
  return null;
}

export function ScrollRestoration() {
  return null;
}

type RouteErrorResponse = {
  status: number;
  statusText?: string;
};

export function isRouteErrorResponse(error: unknown): error is RouteErrorResponse {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof (error as { status?: unknown }).status === "number"
  );
}
