import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App.jsx';
import { ErrorBoundary } from '@travel-booking/ui';
import { MotionProvider } from './motion/MotionProvider.jsx';
import { SessionProvider } from './session/SessionProvider.jsx';
import './styles/index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary message="Halaman tidak dapat ditampilkan. Pesanan dan pembayaran Anda tidak terpengaruh.">
      <BrowserRouter>
        <MotionProvider>
          <SessionProvider>
            <App />
          </SessionProvider>
        </MotionProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>
);
