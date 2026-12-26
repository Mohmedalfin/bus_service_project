import { Route, Routes } from 'react-router-dom';
import { AdminShell } from './layout/AdminShell.jsx';
import { FleetsPage } from './pages/FleetsPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { OperatorsPage } from './pages/OperatorsPage.jsx';
import { OrdersPage } from './pages/OrdersPage.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { PaymentsPage } from './pages/PaymentsPage.jsx';
import { ReportPage } from './pages/ReportPage.jsx';
import { RoutesPage } from './pages/RoutesPage.jsx';
import { ScheduleDetailPage } from './pages/ScheduleDetailPage.jsx';
import { SchedulesPage } from './pages/SchedulesPage.jsx';

export function App() {
  return (
    <Routes>
      <Route path="/masuk" element={<LoginPage />} />
      <Route element={<AdminShell />}>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/laporan" element={<ReportPage />} />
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
