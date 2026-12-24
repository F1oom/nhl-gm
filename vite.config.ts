import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * The offline copy (pwa/sw.js): after a build, write dist/sw.js with this build's version
 * and the list of its files, so an installed game opens with no connection. The 3D view
 * (dist/unity) and the commentary's clips (dist/commentary) are left out of the list: they're
 * kept the first time they're used.
 */
function offlineCopy(): Plugin {
  let outDir = "dist";
  return {
    name: "nhl-gm-offline-copy",
    apply: "build",
    configResolved(c) { outDir = c.build.outDir; },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f);
          const rel = relative(outDir, p).split("\\").join("/");
          if (statSync(p).isDirectory()) { if (rel !== "unity" && rel !== "commentary") walk(p); }
          else if (rel !== "sw.js") files.push(rel);
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest("hex").slice(0, 12);
      const body = readFileSync(fileURLToPath(new URL("./pwa/sw.js", import.meta.url)), "utf8");
      writeFileSync(join(outDir, "sw.js"), `const VERSION = ${JSON.stringify(version)};\nconst PRECACHE = ${JSON.stringify(files)};\n${body}`);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), offlineCopy()],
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
