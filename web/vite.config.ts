import { defineConfig, type Plugin } from "vite";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, basename } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

const PROJECTS_DIR = resolve(import.meta.dirname, "../projects");

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((ok, fail) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => ok(data));
    req.on("error", fail);
  });
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

/** Reads and writes project JSON files in ../projects (dev and preview server only). */
function projectsApi(): Plugin {
  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? "", "http://localhost");
    if (!url.pathname.startsWith("/api/projects")) return next();
    try {
      if (!existsSync(PROJECTS_DIR)) mkdirSync(PROJECTS_DIR, { recursive: true });
      const rest = decodeURIComponent(url.pathname.slice("/api/projects".length).replace(/^\//, ""));
      if (!rest) {
        const projects = readdirSync(PROJECTS_DIR)
          .filter((f) => f.endsWith(".json"))
          .map((file) => {
            try {
              const json = JSON.parse(readFileSync(resolve(PROJECTS_DIR, file), "utf8"));
              const legacy = Array.isArray(json);
              const meta = legacy ? json[0] : json;
              return { file, name: meta?.name ?? file, date: meta?.date ?? "", legacy };
            } catch {
              return null;
            }
          })
          .filter(Boolean);
        return send(res, 200, { projects });
      }
      const file = basename(rest);
      if (file !== rest || !/^[\w.-]+\.json$/.test(file)) return send(res, 400, { error: "Neplatný název souboru" });
      const path = resolve(PROJECTS_DIR, file);
      if (req.method === "GET") {
        if (!existsSync(path)) return send(res, 404, { error: "Soubor neexistuje" });
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        return res.end(readFileSync(path, "utf8"));
      }
      if (req.method === "PUT") {
        const body = await readBody(req);
        JSON.parse(body);
        writeFileSync(path, body, "utf8");
        return send(res, 200, { ok: true });
      }
      send(res, 405, { error: "Metoda není podporována" });
    } catch (err) {
      send(res, 500, { error: String(err) });
    }
  };
  return {
    name: "projects-api",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  // relative paths - the build works in any folder (https://app.makuderovi.cz/flat-designer-3d/, npm run upload)
  base: "./",
  plugins: [projectsApi()],
  server: { port: 5173 },
  // three.js alone is ~600 kB; splitting would not help a single-page app like this.
  build: { chunkSizeWarningLimit: 1000 },
});
