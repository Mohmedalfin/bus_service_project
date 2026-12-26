import { useRef } from 'react';
import { Button, Dialog, Skeleton, StateMessage, useAsync } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';
import { useSession } from '../session/SessionProvider.jsx';

/**
 * Rincian sebuah baris di panel samping (lembar bawah di ponsel). Terbuka selama `id` ada di alamat.
 * `title(item)` dipanggil dengan null selama memuat; `children(item)` menggambar isinya.
 */
export function DetailDrawer({ id, load, label, title, onClose, children }) {
  const { token } = useSession();
  const { status, data, error, reload } = useAsync((signal) => (id ? load(id, { token, signal }).then((res) => ({ id, item: res.data })) : Promise.resolve(null)), [id]);
  const item = data?.id === id ? data?.item : null; // rincian sebelumnya tidak tampil di bawah judul yang baru
  const shown = useRef(null); // isi terakhir tetap tampil selama animasi menutup
  if (id) {
    const missing = status === 'error' && (error.status === 404 || error.code === 'INVALID_ID');
    let body = <Skeleton rows={2} height={160} label={`Memuat ${label.toLowerCase()}`} />;
    if (status === 'error') {
      body = (
        <StateMessage icon="alert" headingLevel="h3" title={missing ? `${label} tidak ditemukan` : `${label} tidak dapat dimuat`} action={!missing && <Button onClick={reload}>Coba Lagi</Button>}>
          {missing ? 'Periksa alamatnya atau pilih dari daftar.' : describeError(error)}
        </StateMessage>
      );
    } else if (item) {
      body = children(item);
    }
    shown.current = { title: title(item), body };
  }
  function close() {
    onClose();
    // Pemicunya sudah tidak ada bila rincian dibuka dari tautan langsung; fokus tidak boleh hilang.
    setTimeout(() => { if (document.activeElement === document.body) { document.querySelector('main')?.focus({ preventScroll: true }); } });
  }
  return <Dialog open={Boolean(id)} onClose={close} title={shown.current?.title} className="drawer"><div className="drawer-body">{shown.current?.body}</div></Dialog>;
}
