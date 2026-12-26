import { useSearchParams } from 'react-router-dom';
import { useAsync } from '@travel-booking/ui';
import { useSession } from '../session/SessionProvider.jsx';

// Daftar berhalaman. Nomor halaman ada di alamat (?hal=2) agar muat ulang dan tombol kembali tetap benar.
// deps: saringan di luar nomor halaman; `load` dipanggil lagi saat berubah.
export function usePagedList(load, deps = []) {
  const { token } = useSession();
  const [params, setParams] = useSearchParams();
  const asked = Number.parseInt(params.get('hal'), 10);
  const page = asked > 1 ? Math.min(asked, 10000) : 1;
  const { status, data, error, reload, refresh } = useAsync((signal) => load({ token, page, signal }), [page, ...deps]);

  function setPage(next) {
    setParams((prev) => {
      const query = new URLSearchParams(prev);
      if (next > 1) { query.set('hal', next); } else { query.delete('hal'); }
      return query;
    });
    window.scrollTo(0, 0);
  }

  return { status, error, reload, refresh, page, setPage, items: data && data.data, hasMore: Boolean(data?.hasMore) };
}
