import { createApp, parseOrigins, parseTrustProxy } from "./app.js";

const app = createApp({
  allowedOrigins: parseOrigins(process.env.ALLOWED_ORIGINS),
  // Render sets RENDER=true in its environment
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY, Boolean(process.env.RENDER)),
});

const PORT = Number(process.env.PORT) || 5001;
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
