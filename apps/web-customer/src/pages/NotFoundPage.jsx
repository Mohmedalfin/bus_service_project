import { Button } from '../components/ui/Button.jsx';
import { StateMessage } from '../components/ui/Feedback.jsx';

export function NotFoundPage() {
  return (
    <div className="page page-narrow page-center">
      <StateMessage icon="search" title="Halaman tidak ditemukan" headingLevel="h1" action={<Button to="/cari">Ke beranda</Button>}>Alamat yang Anda buka tidak tersedia atau sudah dipindahkan.</StateMessage>
    </div>
  );
}
