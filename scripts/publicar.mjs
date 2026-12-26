import { execFileSync } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

await mkdir(new URL("../public/", import.meta.url), { recursive: true });
execFileSync(process.execPath, [fileURLToPath(new URL("demo.mjs", import.meta.url))], { stdio: "inherit" });
await Promise.all([
  copyFile(new URL("../demo.html", import.meta.url), new URL("../public/index.html", import.meta.url)),
  copyFile(new URL("../DECISIONES.md", import.meta.url), new URL("../public/decisiones.md", import.meta.url)),
]);
