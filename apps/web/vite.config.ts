import { defineConfig, loadEnv } from "vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { manualVendorChunk } from "./src/build/chunkPlan";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * mtime of the agent server source, injected into the web bundle.
 *
 * The running agent reports the mtime of the same file as its build identity. Comparing
 * them lets the dashboard detect, in the browser, that it is talking to a STALE agent
 * process still holding port 48732 — the failure mode in which a freshly deployed fix
 * appears to change nothing, because the UI is still executing the previous build.
 */
const AGENT_SERVER_SOURCE = path.resolve(__dirname, "../agent/src/ws/realtimeServer.ts");
const agentSourceMtime = (() => {
  try {
    return String(fs.statSync(AGENT_SERVER_SOURCE).mtimeMs);
  } catch {
    return "";
  }
})();

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname, "../.."), "");
  return {
    plugins: [tailwindcss(), react()],
    clearScreen: false,
    envPrefix: ["VITE_", "TAURI_ENV_"],
    resolve: {
      alias: {
        "@sbg-ops/types": path.resolve(__dirname, "../../packages/types/src/index.ts")
      }
    },
    define: {
      "import.meta.env.VITE_AGENT_SOURCE_MTIME": JSON.stringify(agentSourceMtime),
      // Allow the agent endpoint to be overridden at build time, e.g.
      // VITE_AGENT_URL=http://192.168.1.20:48732 npm run build -w apps/web
      "import.meta.env.VITE_AGENT_URL": JSON.stringify(env.VITE_AGENT_URL ?? "")
    },
    server: {
      port: 5173,
      // Sans `strictPort`, Vite glisse silencieusement sur 5174 quand 5173 est
      // pris — et le navigateur ouvert par le lanceur pointe alors sur 5173,
      // c'est-à-dire sur autre chose. Un port décalé doit être une erreur
      // visible, pas une redirection muette.
      strictPort: true,
      host: true
    },
    preview: {
      // `vite preview` écoute sur 4173 par défaut. Le lanceur ouvre 5173 : sans
      // cette ligne, il ouvrirait une page vide en croyant ouvrir le tableau de
      // bord. Les deux chemins doivent publier sur le MÊME port.
      port: 5173,
      strictPort: true,
      host: true
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: manualVendorChunk
        },
        input: {
          app: path.resolve(__dirname, "index.html")
        }
      }
    }
  };
});
