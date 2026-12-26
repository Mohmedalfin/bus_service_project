import { Navigate, Route, Routes } from 'react-router-dom';
import { OperatorShell } from './layout/OperatorShell.jsx';
import { DutiesPage } from './pages/DutiesPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';

export function App() {
  return (
    <Routes>
      <Route path="/masuk" element={<LoginPage />} />
      <Route element={<OperatorShell />}>
        <Route path="/" element={<DutiesPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
