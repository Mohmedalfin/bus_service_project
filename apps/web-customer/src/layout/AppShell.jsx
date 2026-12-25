import { Outlet, useLocation } from 'react-router-dom';
import { PageTransition } from '../motion/PageTransition.jsx';

export function AppShell() {
  const { pathname } = useLocation();
  return (
    <main className="app-shell">
      <PageTransition key={pathname}>
        <Outlet />
      </PageTransition>
    </main>
  );
}
