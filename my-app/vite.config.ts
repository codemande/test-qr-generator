import process from "node:process";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Social preview tags need absolute URLs. Use VITE_SITE_URL when set, else the
// production domain Vercel exposes at build time, else keep root-relative paths.
function siteMeta(env: Record<string, string>): Plugin {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const siteUrl = (env.VITE_SITE_URL || (vercel ? `https://${vercel}` : "")).replace(/\/+$/, "");
  const apiUrl = (env.VITE_API_URL ?? "").replace(/\/+$/, "");
  return {
    name: "qr-studio-site-meta",
    transformIndexHtml: {
      order: "pre",
      handler(html: string) {
        let out = html.replaceAll("%SITE_URL%", siteUrl);
        // No API configured: drop the preconnect hint instead of leaving a placeholder
        out = apiUrl
          ? out.replaceAll("%VITE_API_URL%", apiUrl)
          : out.replace(/\s*<link rel="preconnect" href="%VITE_API_URL%"[^>]*>/, "");
        if (!siteUrl) return out;
        return {
          html: out,
          tags: [
            { tag: "link", attrs: { rel: "canonical", href: `${siteUrl}/` }, injectTo: "head" },
            { tag: "meta", attrs: { property: "og:url", content: `${siteUrl}/` }, injectTo: "head" },
          ],
        };
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [react(), siteMeta(env)],
  };
});
