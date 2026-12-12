import { defineConfig } from "vite";
export default defineConfig({
  root: "apps/web",
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
  server: {
    proxy: { "/api": "http://localhost:3000" },
    fs: { allow: [process.cwd()] },
    strictPort: true,
  },
});
