// The mandal app's API client (member login). Donor pages use plain fetch to stay small.
import { createApiClient } from '@vargani/shared';
import { currentLang } from './i18n';

export const api = createApiClient({
  baseUrl: import.meta.env.VITE_API_URL ?? '',
  refreshPath: '/api/v1/auth/refresh',
  getLang: currentLang,
});
