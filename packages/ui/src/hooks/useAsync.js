import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Menjalankan `run(signal)` saat `deps` berubah dan menyediakan `reload`.
 * Permintaan lama dibatalkan; hasil yang terlambat tidak menimpa state.
 */
export function useAsync(run, deps) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [tick, setTick] = useState(0);
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ status: 'loading', data: prev.data, error: null }));
    runRef.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setState({ status: 'success', data, error: null });
        }
      },
      (error) => {
        if (!controller.signal.aborted) {
          setState({ status: 'error', data: null, error });
        }
      }
    );
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}
