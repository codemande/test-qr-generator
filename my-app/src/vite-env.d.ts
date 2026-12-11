/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Express API (no trailing slash needed). Optional: without it the API button explains it is not configured. */
  readonly VITE_API_URL?: string;
  /** Public site URL for canonical and Open Graph tags. Read in vite.config.ts at build time. */
  readonly VITE_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
