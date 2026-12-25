import { Route, Routes } from 'react-router-dom';
import { AppShell } from './layout/AppShell.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { PlaceholderPage } from './pages/PlaceholderPage.jsx';
import { WelcomePage } from './pages/WelcomePage.jsx';
import { SCREENS } from './config/screens.js';

// Layar yang sudah diimplementasikan; sisanya tetap kerangka sampai fasenya dikerjakan.
const IMPLEMENTED = {
  welcome: () => <WelcomePage />,
  login: () => <AuthPage mode="login" />
};

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        {SCREENS.map((screen) => {
          const render = IMPLEMENTED[screen.key];
          return <Route key={screen.key} path={screen.path} element={render ? render() : <PlaceholderPage screen={screen} />} />;
        })}
        <Route path="/daftar" element={<AuthPage mode="register" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
