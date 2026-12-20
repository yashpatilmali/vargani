/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin. Empty (the default) means same origin, through the dev proxy or a reverse proxy. */
  readonly VITE_API_URL?: string;
  /** Cloudflare Turnstile site key. Empty disables the widget (development). */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
