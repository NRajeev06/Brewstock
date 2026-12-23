import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { cafeSnapshot, getCafeId, subscribeToCache } from "./api";

// Unfiltered reads share their cached data across pages. The API layer shares in-flight
// requests with the navigation badges and other pages.
export default function useCafeQuery(path, read, { interval = 0, manual = false, reload = read, includeCafeParam = true } = {}) {
  const cafeId = getCafeId();
  const data = useSyncExternalStore(subscribeToCache, () => cafeSnapshot(path, includeCafeParam ? undefined : {}));
  const [status, setStatus] = useState("idle");
  const load = useCallback(request => request().then(
    () => setStatus("idle"),
    () => setStatus("failed"),
  ), []);

  useEffect(() => {
    if (manual) return;
    load(read);
    if (!interval) return;
    const timer = setInterval(() => {
      if (!document.hidden) load(read);
    }, interval);
    return () => clearInterval(timer);
  }, [cafeId, manual, interval, load, read]);

  const failed = status === "failed";
  return {
    data,
    loading: (data === undefined && !failed) || (manual && status === "refreshing"),
    error: data === undefined && failed,
    stale: data !== undefined && failed,
    refresh: () => {
      setStatus("refreshing");
      return load(reload);
    },
  };
}
