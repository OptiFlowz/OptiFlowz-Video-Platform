import { useSyncExternalStore } from "react";

type MediaQueryStore = {
  mqlMap: Map<string, MediaQueryList>;
  listenerMap: Map<string, Set<() => void>>;
};

const windowStores = new WeakMap<Window, MediaQueryStore>();

function getMediaQueryEntry(query: string): { mql: MediaQueryList; listeners: Set<() => void> } | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  let store = windowStores.get(window);
  if (!store) {
    store = { mqlMap: new Map(), listenerMap: new Map() };
    windowStores.set(window, store);
  }
  let mql = store.mqlMap.get(query);
  let listeners = store.listenerMap.get(query);
  if (!mql || !listeners) {
    mql = window.matchMedia(query);
    listeners = new Set<() => void>();
    store.mqlMap.set(query, mql);
    store.listenerMap.set(query, listeners);
    const currentListeners = listeners;
    const notify = () => {
      for (const listener of currentListeners) listener();
    };
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", notify);
    } else if (typeof mql.addListener === "function") {
      mql.addListener(notify);
    }
  }
  return { mql, listeners };
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      const entry = getMediaQueryEntry(query);
      if (!entry) return () => {};
      entry.listeners.add(onStoreChange);
      return () => {
        entry.listeners.delete(onStoreChange);
      };
    },
    () => getMediaQueryEntry(query)?.mql.matches ?? false,
    () => false,
  );
}
