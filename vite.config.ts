import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Pubblicata su https://slucky-studio.github.io/medstock/
const BASE = "/medstock/";

export default defineConfig({
  base: BASE,
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync("package.json", "utf8")).version) },
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icons/apple-touch-icon-v3.png", "wasm/zxing_reader.wasm"],
      manifest: {
        name: "MEDSTOCK",
        short_name: "MEDSTOCK",
        description: "Inventario dell'armadio",
        lang: "it",
        start_url: BASE,
        scope: BASE,
        display: "standalone",
        orientation: "portrait",
        background_color: "#0E0F11",
        theme_color: "#0E0F11",
        icons: [
          { src: "icons/icon-192-v3.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512-v3.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-512-v3.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg,wasm,webmanifest}"],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  worker: { format: "es" },
});
