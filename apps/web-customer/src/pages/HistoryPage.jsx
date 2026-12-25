import { useState } from 'react';
import { HISTORY_FILTERS } from '../booking/statusLabels.js';
import { BookingCard, BookingList } from '../components/BookingList.jsx';
import { Button } from '../components/ui/Button.jsx';
import { StateMessage } from '../components/ui/Feedback.jsx';
import { OptionBar } from '../components/ui/OptionBar.jsx';
import { useBookingList } from '../hooks/useBookingList.js';

// Layar 09 · Riwayat pesanan (PUB-43). Hanya milik pelanggan yang login; server yang menegakkan kepemilikan.
export function HistoryPage() {
  const [filter, setFilter] = useState(HISTORY_FILTERS[0]);
  const list = useBookingList(filter.status);
  return (
    <div className="page page-narrow">
      <h1 className="title page-title">Riwayat <b>Pesanan</b></h1>
      <OptionBar variant="chips" label="Filter status" items={HISTORY_FILTERS.map((f) => ({ key: f.key, label: f.label, active: f.key === filter.key, onSelect: () => setFilter(f) }))} />
      <BookingList
        list={list}
        render={(items) => <ul className="stack">{items.map((item) => <BookingCard key={item.id} item={item} />)}</ul>}
        empty={(
          <StateMessage icon="hist" title="Belum ada pesanan" action={<Button to="/cari">Cari jadwal</Button>}>
            {filter.status ? 'Tidak ada pesanan dengan status ini.' : 'Pesanan Anda akan muncul di sini setelah Anda memesan kursi.'}
          </StateMessage>
        )}
      />
    </div>
  );
}
