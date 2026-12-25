import { Route, Routes } from 'react-router-dom';
import { AppShell } from './layout/AppShell.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { OrderPage } from './pages/OrderPage.jsx';
import { PassengersPage } from './pages/PassengersPage.jsx';
import { PaymentReturnPage } from './pages/PaymentReturnPage.jsx';
import { PayPage } from './pages/PayPage.jsx';
import { PlaceholderPage } from './pages/PlaceholderPage.jsx';
import { ResultsPage } from './pages/ResultsPage.jsx';
import { SeatsPage } from './pages/SeatsPage.jsx';
import { WelcomePage } from './pages/WelcomePage.jsx';
import { RequireAuth } from './session/RequireAuth.jsx';
import { SCREENS } from './config/screens.js';

// Layar yang sudah diimplementasikan; sisanya tetap kerangka sampai fasenya dikerjakan.
// Layar yang memerlukan login dibungkus RequireAuth (server tetap memverifikasi token dan kepemilikan).
const IMPLEMENTED = {
  welcome: () => <WelcomePage />,
  search: () => <HomePage />,
  results: () => <ResultsPage />,
  seats: () => <SeatsPage />,
  passengers: () => <PassengersPage />,
  pay: () => <PayPage />,
  confirmed: () => <OrderPage />,
  login: () => <AuthPage mode="login" />
};
const PROTECTED = new Set(['passengers', 'pay', 'confirmed', 'ticket', 'history']);

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        {SCREENS.map((screen) => {
          const render = IMPLEMENTED[screen.key];
          let element = render ? render() : <PlaceholderPage screen={screen} />;
          if (PROTECTED.has(screen.key)) {
            element = <RequireAuth>{element}</RequireAuth>;
          }
          return <Route key={screen.key} path={screen.path} element={element} />;
        })}
        <Route path="/pembayaran/selesai" element={<RequireAuth><PaymentReturnPage /></RequireAuth>} />
        <Route path="/daftar" element={<AuthPage mode="register" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
