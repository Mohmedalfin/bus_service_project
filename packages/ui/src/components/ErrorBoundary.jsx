import { Component } from 'react';
import { Button } from './Button.jsx';
import { StateMessage } from './Feedback.jsx';

// Jaring pengaman terakhir: galat render tak terduga tidak boleh menjadi layar putih. Tidak menampilkan detail
// galat (stack/pesan internal) kepada pengguna dan tidak mencatat data apa pun ke konsol. `message` = penjelasan aplikasi.
export class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) {
      return this.props.children;
    }
    return (
      <main className="page page-narrow page-center">
        <StateMessage icon="alert" role="alert" title="Terjadi kesalahan" headingLevel="h1" action={<Button onClick={() => window.location.assign('/')}>Muat ulang aplikasi</Button>}>
          {this.props.message || 'Halaman tidak dapat ditampilkan.'}
        </StateMessage>
      </main>
    );
  }
}
