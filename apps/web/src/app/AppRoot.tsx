// The mandal app (/app/*): its own providers and routes, loaded only when a member visits.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { registerServiceWorker } from '../pwa/register';
import { AppLayout } from './AppLayout';
import { AuthProvider, RequireAuth } from './auth';
import { LoginPage } from './LoginPage';
import { MandalHomePage } from './MandalHomePage';
import { MandalsPage } from './MandalsPage';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false } },
});

export default function AppRoot() {
  useEffect(() => {
    registerServiceWorker();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider onLogout={() => queryClient.clear()}>
        <Routes>
          <Route path="login" element={<LoginPage />} />
          <Route
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route index element={<MandalsPage />} />
            <Route path="m/:mandalId" element={<MandalHomePage />} />
          </Route>
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </AuthProvider>
    </QueryClientProvider>
  );
}
