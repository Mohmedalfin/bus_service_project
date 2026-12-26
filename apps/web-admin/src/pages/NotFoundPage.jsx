import { Button, StateMessage } from '@travel-booking/ui';

export function NotFoundPage() {
  return (
    <StateMessage icon="search" title="Halaman tidak ditemukan" headingLevel="h1" action={<Button to="/">Ke ringkasan</Button>}>
      Alamat yang Anda buka tidak tersedia atau sudah dipindahkan.
    </StateMessage>
  );
}
