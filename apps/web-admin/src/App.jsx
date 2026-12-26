import { Route, Routes } from 'react-router-dom';
import { SCREENS } from './config/screens.js';
import { AdminShell } from './layout/AdminShell.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { PendingPage } from './pages/PendingPage.jsx';

export function App() {
  return (
    <Routes>
      <Route path="/masuk" element={<LoginPage />} />
      <Route element={<AdminShell />}>
        {SCREENS.map((screen) => <Route key={screen.path} path={screen.path} element={<PendingPage screen={screen} />} />)}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
