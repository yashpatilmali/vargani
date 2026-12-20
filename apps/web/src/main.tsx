// Entry point. Kept tiny on purpose: every page is a lazy chunk (see routes.tsx), so the
// donor page downloads only what it needs.
import './styles.css';
import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { PageLoading } from './components/PageLoading';
import { initI18n } from './lib/i18n';
import { AppRoutes } from './routes';

void initI18n().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <Suspense fallback={<PageLoading />}>
          <AppRoutes />
        </Suspense>
      </BrowserRouter>
    </StrictMode>,
  );
});
