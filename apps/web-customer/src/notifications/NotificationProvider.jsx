import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { listBookings } from '../api/bookings.js';
import { useSession } from '../session/SessionProvider.jsx';
import { deriveNotifications } from './deriveNotifications.js';
import { loadRead, saveRead } from './readStore.js';

const LIMIT = 20;
const MIN_REFRESH_MS = 30_000; // hemat batas laju: paling sering dua kali per menit, dipicu navigasi atau kembali ke tab
const AUTO_READ_MS = 7 * 86_400_000; // kabar lama tidak menumpuk sebagai "belum dibaca" di perangkat baru
const EMPTY = { status: 'idle', items: [], unread: 0, refresh: () => {}, markRead: () => {}, markAllRead: () => {} };
const NotificationContext = createContext(EMPTY);

export function NotificationProvider({ children }) {
  const { status: session, token, user } = useSession();
  const userId = session === 'authenticated' ? user.id : null;
  const { pathname } = useLocation();
  const [state, setState] = useState({ status: 'idle', bookings: [] });
  const [read, setRead] = useState(() => new Set());
  const lastRef = useRef(0);
  const abortRef = useRef(null);

  const refresh = useCallback(() => {
    if (!userId) {
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    lastRef.current = Date.now();
    setState((prev) => ({ ...prev, status: prev.status === 'ready' ? 'ready' : 'loading' }));
    listBookings({ page: 1, limit: LIMIT }, { token, signal: controller.signal }).then(
      ({ data }) => { if (!controller.signal.aborted) { setState({ status: 'ready', bookings: data }); } },
      () => { if (!controller.signal.aborted) { setState((prev) => ({ ...prev, status: prev.bookings.length > 0 ? 'ready' : 'error' })); } }
    );
  }, [userId, token]);

  useEffect(() => {
    setState({ status: 'idle', bookings: [] });
    setRead(userId ? loadRead(userId) : new Set());
    lastRef.current = 0;
    return () => abortRef.current?.abort();
  }, [userId]);

  useEffect(() => {
    const due = () => Date.now() - lastRef.current >= MIN_REFRESH_MS;
    if (due()) {
      refresh();
    }
    const onVisible = () => { if (document.visibilityState === 'visible' && due()) { refresh(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh, pathname]);

  const items = useMemo(() => {
    const cutoff = Date.now() - AUTO_READ_MS;
    return deriveNotifications(state.bookings).map((n) => ({ ...n, read: read.has(n.id) || Date.parse(n.at) < cutoff }));
  }, [state.bookings, read]);

  const add = useCallback((ids) => setRead((prev) => {
    const next = new Set([...prev, ...ids]);
    saveRead(userId, next);
    return next;
  }), [userId]);
  const markRead = useCallback((id) => add([id]), [add]);
  const markAllRead = useCallback(() => add(items.map((n) => n.id)), [add, items]);

  const value = useMemo(() => ({ status: state.status, items, unread: items.filter((n) => !n.read).length, refresh, markRead, markAllRead }), [state.status, items, refresh, markRead, markAllRead]);
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export const useNotifications = () => useContext(NotificationContext);
