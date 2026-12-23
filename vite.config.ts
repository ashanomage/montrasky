import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// dev: star files and the logo proxy come from the live host by default
const VPS = process.env.SKY_MIRROR ?? "https://montrasky.online";
export default defineConfig({
  plugins: [react()],
  build: { target: "es2022", chunkSizeWarningLimit: 2000, assetsInlineLimit: 0 },
  server: { proxy: { "/data": { target: VPS, changeOrigin: true }, "/api/img": { target: VPS, changeOrigin: true } } },
});
