"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getToken, subscribeToSession, isRedirectingToLogin } from "./session";

import Loader from "~/components/loaders/loader";

const UNHYDRATED = Symbol("unhydrated");
type SessionSnapshot = string | null | typeof UNHYDRATED;

function SessionQueries({ children }: { children: React.ReactNode }) {
  // A fresh cache and component tree for each session, including legacy query keys.
  const [client] = useState(() => new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
    },
  }));
  useEffect(() => () => {
    void client.cancelQueries();
    client.clear();
  }, [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export default function SessionBoundary({ children }: { children: React.ReactNode }) {
  const redirecting = useSyncExternalStore(subscribeToSession, isRedirectingToLogin, () => false);
  const token = useSyncExternalStore<SessionSnapshot>(subscribeToSession, getToken, () => UNHYDRATED);
  const [session, setSession] = useState<{ token: SessionSnapshot; key: number }>(() => ({ token, key: 0 }));

  // Preserve the hydrated DOM and QueryClient on the initial SSR -> stored session handoff;
  // only remount when the client session actually changes (login, logout, account switch).
  if (token !== UNHYDRATED && session.token !== token) {
    setSession(current => ({
      token,
      key: current.token === UNHYDRATED ? current.key : current.key + 1,
    }));
  }

  if (redirecting) return <Loader />;
  return <SessionQueries key={session.key}>{children}</SessionQueries>;
}
