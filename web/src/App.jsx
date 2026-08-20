import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import Layout from './Layout.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import Login from './pages/Login.jsx';
import Setup from './pages/Setup.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Players from './pages/Players.jsx';
import World from './pages/World.jsx';
import Monitoring from './pages/Monitoring.jsx';
import Console from './pages/Console.jsx';
import Marketplace from './pages/Marketplace.jsx';
import Users from './pages/Users.jsx';
import Settings from './pages/Settings.jsx';
import Hosting from './pages/Hosting.jsx';
import LiveMap from './pages/LiveMap.jsx';
import FileManager from './pages/FileManager.jsx';
import Database from './pages/Database.jsx';
import Extra from './pages/Extra.jsx';

function Protected({ children }) {
  const { user, ready, needsSetup } = useAuth();
  if (!ready) return null;
  if (!user && needsSetup) return <Navigate to="/setup" replace />;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function RoutedErrorBoundary({ children }) {
  const location = useLocation();
  return <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>;
}

function useDismissBootSplash(ready) {
  useEffect(() => {
    if (!ready) return;
    const splash = document.getElementById('boot-splash');
    if (!splash) return;
    splash.classList.add('fade-out');
    const t = setTimeout(() => splash.remove(), 550);
    return () => clearTimeout(t);
  }, [ready]);
}

export default function App() {
  const { ready } = useAuth();
  useDismissBootSplash(ready);
  if (!ready) return null;

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/setup" element={<Setup />} />
      <Route
        path="/*"
        element={
          <Protected>
            <Layout>
              <RoutedErrorBoundary>
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/players" element={<Players />} />
                <Route path="/world" element={<World />} />
                <Route path="/monitoring" element={<Monitoring />} />
                <Route path="/console" element={<Console />} />
                <Route path="/marketplace" element={<Marketplace />} />
                <Route path="/users" element={<Users />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/hosting" element={<Hosting />} />
                <Route path="/map" element={<LiveMap />} />
                <Route path="/files" element={<FileManager />} />
                <Route path="/database" element={<Database />} />
                <Route path="/extra" element={<Extra />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              </RoutedErrorBoundary>
            </Layout>
          </Protected>
        }
      />
    </Routes>
  );
}
