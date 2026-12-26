import { Route, Routes } from 'react-router-dom';
import { SCREENS } from './config/screens.js';
import { AdminShell } from './layout/AdminShell.jsx';
import { FleetsPage } from './pages/FleetsPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { OperatorsPage } from './pages/OperatorsPage.jsx';
import { OrdersPage } from './pages/OrdersPage.jsx';
import { PaymentsPage } from './pages/PaymentsPage.jsx';
import { PendingPage } from './pages/PendingPage.jsx';
import { RoutesPage } from './pages/RoutesPage.jsx';
import { ScheduleDetailPage } from './pages/ScheduleDetailPage.jsx';
import { SchedulesPage } from './pages/SchedulesPage.jsx';

export function App() {
  return (
    <Routes>
      <Route path="/masuk" element={<LoginPage />} />
      <Route element={<AdminShell />}>
        {SCREENS.filter((screen) => screen.phase).map((screen) => <Route key={screen.path} path={screen.path} element={<PendingPage screen={screen} />} />)}
        <Route path="/jadwal" element={<SchedulesPage />} />
        <Route path="/jadwal/:id" element={<ScheduleDetailPage />} />
        <Route path="/pesanan/:id?" element={<OrdersPage />} />
        <Route path="/pembayaran/:tab?/:id?" element={<PaymentsPage />} />
        <Route path="/armada/:id?" element={<FleetsPage />} />
        <Route path="/rute" element={<RoutesPage />} />
        <Route path="/petugas" element={<OperatorsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
