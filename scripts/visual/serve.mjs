/**
 * The app from this folder on its own port (5175), with this folder's 3D build: a worktree has no node_modules of its own, so
 * vite is found in the main folder's. Its career is separate from the other ports'.   node scripts/visual/serve.mjs
 */
import { createServer } from "vite";
const s = await createServer({ server: { port: 5175, strictPort: true } });
await s.listen();
s.printUrls();
