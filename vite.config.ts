import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@engine": fileURLToPath(new URL("./src/engine", import.meta.url)),
      "@data": fileURLToPath(new URL("./src/data", import.meta.url)),
      "@ui": fileURLToPath(new URL("./src/ui", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    // the Unity project (unity/) isn't part of the app, and its editor locks files while it builds;
    // public/unity is the built 3D view, loaded at run time, so a rebuild needn't reload the page
    watch: { ignored: ["**/unity/**", "**/public/unity/**"] },
  },
});
