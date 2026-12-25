import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Icon } from '../Icon.jsx';

const ToastContext = createContext(() => {});
const VISIBLE_MS = 4000;

// Kabar singkat atas tindakan yang sudah selesai (mis. profil tersimpan). Satu pesan pada satu waktu.
export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const notify = useCallback((message) => setToast({ message, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) {
      return undefined;
    }
    const t = setTimeout(() => setToast(null), VISIBLE_MS);
    return () => clearTimeout(t);
  }, [toast]);
  const value = useMemo(() => notify, [notify]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast && <div className="toast" key={toast.id}><Icon name="check" />{toast.message}</div>}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
