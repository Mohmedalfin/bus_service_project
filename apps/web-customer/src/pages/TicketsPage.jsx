import { BookingCard, BookingList } from '../components/BookingList.jsx';
import { Button } from '../components/ui/Button.jsx';
import { StateMessage } from '../components/ui/Feedback.jsx';
import { useBookingList } from '../hooks/useBookingList.js';

function Group({ title, items }) {
  return items.length === 0 ? null : (
    <section>
      <h2 className="group-title">{title}</h2>
      <ul className="stack">{items.map((item) => <BookingCard key={item.id} item={item} showStatus={false} heading="h3" />)}</ul>
    </section>
  );
}

// Tab "Tiket" (navbar mockup): pesanan terkonfirmasi, dipisah menurut waktu berangkat. Data dari PUB-43.
export function TicketsPage() {
  const list = useBookingList('CONFIRMED');
  const now = Date.now();
  const upcoming = (item) => !item.departure_at || Date.parse(item.departure_at) >= now;
  return (
    <div className="page page-narrow">
      <h1 className="title page-title">Tiket <b>Perjalanan</b></h1>
      <BookingList
        list={list}
        render={(items) => (
          <div className="stack-lg">
            <Group title="Akan datang" items={items.filter(upcoming).sort((a, b) => Date.parse(a.departure_at) - Date.parse(b.departure_at))} />
            <Group title="Sudah lewat" items={items.filter((i) => !upcoming(i))} />
          </div>
        )}
        empty={<StateMessage icon="ticket" title="Belum ada tiket" action={<Button to="/cari">Cari jadwal</Button>}>E-ticket muncul di sini setelah pembayaran terkonfirmasi.</StateMessage>}
      />
    </div>
  );
}
