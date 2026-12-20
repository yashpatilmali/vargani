/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin. Empty (the default) means same origin, through the dev proxy or a reverse proxy. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
