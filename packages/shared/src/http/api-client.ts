// A small fetch wrapper used by the web app and the admin portal.
//
// - Sends the access token (kept in memory only, never in localStorage).
// - On 401, refreshes once through the httpOnly refresh cookie and retries the request.
// - Several requests failing at once share one refresh call.
// - REFRESH_RETRY (another tab refreshed a moment ago) is retried after a short pause.
// - Errors become ApiError with the server's error code, which the UI translates.

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

export interface ApiClientOptions {
  /** Empty string means "same origin" (the Vite dev server proxies /api to the API). */
  baseUrl: string;
  /** For example "/api/v1/auth/refresh" or "/api/v1/admin/auth/refresh". */
  refreshPath: string;
  /** Sent as X-Lang so server messages (for example OTP SMS) use the right language. */
  getLang?: () => string;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Set false for public endpoints. */
  auth?: boolean;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createApiClient(options: ApiClientOptions) {
  let accessToken: string | null = null;
  let refreshing: Promise<{ accessToken: string } | null> | null = null;

  async function send(path: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(`${options.baseUrl}${path}`, { credentials: 'include', ...init });
    } catch {
      throw new ApiError(0, 'NETWORK');
    }
  }

  /** Uses the refresh cookie to get a new access token. Returns the response body, or null. */
  function refresh<T extends { accessToken: string }>(): Promise<T | null> {
    refreshing ??= (async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const response = await send(options.refreshPath, { method: 'POST' });
        if (response.ok) {
          const body = (await response.json()) as { accessToken: string };
          accessToken = body.accessToken;
          return body;
        }
        if (response.status === 409) {
          await sleep(300 * (attempt + 1));
          continue;
        }
        accessToken = null;
        return null;
      }
      return null;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing as Promise<T | null>;
  }

  async function request<T>(path: string, opts: RequestOptions = {}, isRetry = false): Promise<T> {
    const headers: Record<string, string> = {};
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.auth !== false && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const lang = options.getLang?.();
    if (lang) headers['X-Lang'] = lang;

    const response = await send(path, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

    if (response.status === 401 && opts.auth !== false && !isRetry) {
      if (await refresh()) return request<T>(path, opts, true);
    }

    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      const error = (data as { error?: { code?: string; details?: unknown } } | null)?.error;
      throw new ApiError(response.status, error?.code ?? 'INTERNAL', error?.details);
    }
    return data as T;
  }

  return {
    request,
    refresh,
    setAccessToken(token: string | null) {
      accessToken = token;
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
