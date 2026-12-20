// Routes. Each page is a lazy chunk loaded only when visited. Donor pages (/, /m, /r, /fonts)
// never import anything from src/app, so donors do not download dashboard code (checked by an
// E2E test). We use the plain <Routes> API rather than createBrowserRouter: it is about 18 KB
// smaller (gzipped) and we do not need loaders or actions.
import { lazy } from 'react';
import { Route, Routes } from 'react-router';

const HomePage = lazy(() => import('./donor/HomePage'));
const MandalPage = lazy(() => import('./donor/MandalPage'));
const ReceiptPage = lazy(() => import('./donor/ReceiptPage'));
const FontCheckPage = lazy(() => import('./donor/FontCheckPage'));
const NotFoundPage = lazy(() => import('./donor/NotFoundPage'));
const AppRoot = lazy(() => import('./app/AppRoot'));

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/m/:slug" element={<MandalPage />} />
      <Route path="/r/:publicId" element={<ReceiptPage />} />
      <Route path="/fonts" element={<FontCheckPage />} />
      <Route path="/app/*" element={<AppRoot />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
