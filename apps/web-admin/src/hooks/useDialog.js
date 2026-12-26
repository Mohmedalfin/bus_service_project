import { useState } from 'react';

// Buka/tutup dialog beserta datanya. Data tidak dibuang saat menutup supaya isi tidak berubah selama animasi keluar;
// `key` baru setiap kali dibuka supaya isian kembali kosong.
export function useDialog() {
  const [state, setState] = useState({ open: false, item: null, key: 0 });
  return {
    ...state,
    show: (item = null) => setState((prev) => ({ open: true, item, key: prev.key + 1 })),
    close: () => setState((prev) => ({ ...prev, open: false }))
  };
}
