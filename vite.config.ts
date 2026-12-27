import { readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
import { darkCss } from "./scripts/dark-css.ts";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Tauri expects a fixed dev port and must not clear its own console output.
export default defineConfig({
  // Ship PDF.js fonts, character maps, colour profiles and image decoders locally.
  plugins: [{
    name: "whitey-pdf-resources",
    apply: "build",
    generateBundle(this: { emitFile(asset: { type: "asset"; fileName: string; source: Uint8Array }): string }) {
      const root = new URL("./node_modules/pdfjs-dist/", import.meta.url);
      const files = ["LICENSE"];
      for (const folder of ["standard_fonts", "cmaps", "iccs", "wasm"]) {
        for (const name of readdirSync(new URL(folder + "/", root))) {
          if (!name.startsWith("quickjs") && !name.endsWith(".wasm")) files.push(folder + "/" + name);
        }
      }
      for (const file of files) this.emitFile({
        type: "asset", fileName: "pdf-resources/" + file, source: readFileSync(new URL(file, root)),
      });
    },
  }],
  css: { postcss: { plugins: [darkCss] } },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  // One source of truth for the version: package.json (Tauri reads it too).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: "es2022",
    sourcemap: true,
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
} as any);
