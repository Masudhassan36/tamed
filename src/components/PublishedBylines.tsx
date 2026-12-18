"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const Bylines = createContext<Record<string, string>>({});

export function PublishedBylines({ children }: { children: ReactNode }) {
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    let controller: AbortController | undefined;
    async function refresh() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/community/bylines", { cache: "no-store", signal: request.signal });
        if (response.ok) {
          const data = await response.json();
          if (!request.signal.aborted) setNames(data);
        }
      } catch { /* The archived bylines are available while the API is offline. */ }
    }
    void refresh();
    window.addEventListener("tamed-bylines-changed", refresh);
    return () => {
      controller?.abort();
      window.removeEventListener("tamed-bylines-changed", refresh);
    };
  }, []);
  return <Bylines.Provider value={names}>{children}</Bylines.Provider>;
}

export function usePublishedBylines() { return useContext(Bylines); }

export function PublishedByline({ slug, name }: { slug: string; name: string }) {
  return usePublishedBylines()[slug] ?? name;
}
