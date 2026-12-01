import { defineConfig } from "vite";

// The preview is served from a *.hxproxy.io hostname, which Vite's dev server
// rejects by default.
export default defineConfig({
  server: { allowedHosts: true },
});
