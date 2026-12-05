import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";

const execute = promisify(execFile);

it("typechecks a Studio edit route in a checkout with no generated route types", async () => {
  const root = process.cwd();
  const fixture = await mkdtemp(path.join(tmpdir(), "maton-route-types-"));
  try {
    const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
    const route = path.join(fixture, "src/app/studio/edit/[videoId]");
    await mkdir(route, { recursive: true });
    await symlink(path.join(root, "node_modules"), path.join(fixture, "node_modules"), process.platform === "win32" ? "junction" : "dir");
    await writeFile(path.join(fixture, "package.json"), JSON.stringify({ name: "route-fixture", scripts: { typecheck: manifest.scripts.typecheck } }));
    await writeFile(path.join(fixture, "tsconfig.json"), await readFile(path.join(root, "tsconfig.json")));
    await writeFile(path.join(route, "page.tsx"), 'export default async function Page({ params }: PageProps<"/studio/edit/[videoId]">) { return (await params).videoId; }');
    await expect(execute("npm", ["run", "typecheck"], { cwd: fixture, shell: process.platform === "win32" })).resolves.toBeDefined();
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
}, 30000);
