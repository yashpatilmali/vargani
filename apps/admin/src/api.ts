import { createApiClient } from '@vargani/shared';
import { i18n } from './i18n';

export const api = createApiClient({
  baseUrl: import.meta.env.VITE_API_URL ?? '',
  refreshPath: '/api/v1/admin/auth/refresh',
  getLang: () => i18n.language,
});
