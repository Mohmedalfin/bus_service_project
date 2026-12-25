import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App.jsx';
import { MotionProvider } from './motion/MotionProvider.jsx';
import { SessionProvider } from './session/SessionProvider.jsx';
import './styles/base.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <MotionProvider>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MotionProvider>
    </BrowserRouter>
  </StrictMode>
);
