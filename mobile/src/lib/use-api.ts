import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";

/** GET our API; refetches when the screen comes back into view. Keeps the last data while refreshing (no layout jump). */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    try {
      const d = await api<T>(path);
      if (n === seq.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (n === seq.current) setError(e instanceof ApiError ? e.message : "Couldn’t load this. Pull down to try again.");
    }
  }, [path]);

  // Load on mount (the first focus event doesn't always fire, e.g. right after sign-in on web),
  // and again whenever the screen comes back into view.
  const focusedOnce = useRef(false);
  useEffect(() => {
    // State is set only after the request resolves: this syncs with our server, not a render loop.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      if (focusedOnce.current) load();
      focusedOnce.current = true;
    }, [load]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return { data, error, refreshing, refresh, reload: load, setData };
}
