import { Button, Skeleton, StateMessage } from '@travel-booking/ui';
import { describeError } from '../api/errors.js';

/**
 * Keadaan sebuah daftar: memuat, gagal, kosong, atau isi. Isi lama tetap tampil selama memuat ulang.
 * API tidak memberi jumlah total (PRD-10 G-05), jadi hanya nomor halaman yang disebut.
 */
export function PagedList({ list, label, empty, children }) {
  const { status, items, error, page, setPage, hasMore, reload } = list;
  if (status === 'error') {
    return <section className="card"><StateMessage icon="alert" title={`${label} tidak dapat dimuat`} action={<Button onClick={reload}>Coba Lagi</Button>}>{describeError(error)}</StateMessage></section>;
  }
  if (!items) {
    return <Skeleton rows={1} height={280} label={`Memuat ${label.toLowerCase()}`} />;
  }
  if (items.length === 0) {
    return (
      <section className="card">
        {page > 1
          ? <StateMessage title="Halaman ini kosong" action={<Button onClick={() => setPage(1)}>Ke Halaman Pertama</Button>} />
          : empty}
      </section>
    );
  }
  const busy = status === 'loading';
  return (
    <section className="panel" aria-busy={busy || undefined}>
      {children(items)}
      {(page > 1 || hasMore) && (
        <nav className="table-foot" aria-label={`Halaman ${label.toLowerCase()}`}>
          <span>Halaman {page}</span>
          <div>
            <Button variant="secondary" size="sm" disabled={page === 1 || busy} onClick={() => setPage(page - 1)}>Sebelumnya</Button>
            <Button variant="secondary" size="sm" disabled={!hasMore || busy} onClick={() => setPage(page + 1)}>Berikutnya</Button>
          </div>
        </nav>
      )}
    </section>
  );
}
