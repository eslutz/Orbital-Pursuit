import { build } from "esbuild";
import { copyFile, readFile, writeFile } from "node:fs/promises";
await build({
  entryPoints: ["apps/api/functions.ts"],
  outfile: "dist/api/index.mjs",
  bundle: true,
  packages: "external",
  platform: "node",
  format: "esm",
  target: "node22",
});
await copyFile("apps/api/host.json", "dist/api/host.json");
const { name, version, dependencies } = JSON.parse(
  await readFile("package.json", "utf8"),
);
await writeFile(
  "dist/api/package.json",
  JSON.stringify({
    name,
    version,
    private: true,
    type: "module",
    main: "index.mjs",
    dependencies,
  }),
);
await copyFile("package-lock.json", "dist/api/package-lock.json");
