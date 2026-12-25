import { Route, Routes } from 'react-router-dom';
import { AppShell } from './layout/AppShell.jsx';
import { PlaceholderPage } from './pages/PlaceholderPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { REGISTER_PATH, SCREENS } from './config/screens.js';

const REGISTER_SCREEN = { id: '10', key: 'register', title: 'Daftar', phase: 'F01', endpoints: ['PUB-01 POST /auth/register'] };

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        {SCREENS.map((screen) => (
          <Route key={screen.key} path={screen.path} element={<PlaceholderPage screen={screen} />} />
        ))}
        <Route path={REGISTER_PATH} element={<PlaceholderPage screen={REGISTER_SCREEN} />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
