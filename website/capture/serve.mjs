// Match the production document policy while testing demos, downloads and video seeking.
import { readFileSync } from "node:fs";
import { preview } from "vite";

const { headers } = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const policy = headers.find(rule => rule.source === "/(.*)").headers;
await preview({
  configFile: false,
  build: { outDir: "website" },
  preview: {
    host: "127.0.0.1", port: 8080, strictPort: true,
    headers: Object.fromEntries(policy.map(({ key, value }) => [key, value])),
  },
});
