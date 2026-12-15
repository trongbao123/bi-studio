import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import postgres from "postgres";
import { prepareClip, searchPixabay } from "./build-radio-library.mjs";

async function prepareImport({ id, scene, directory }) {
  const previous = execFileSync("python3", ["scripts/radio-library-release.py", "find-import", "--clip-id", String(id)]);
  const published = JSON.parse(previous);
  if (published) {
    return published;
  }

  const hits = await searchPixabay({ cache: directory, id });
  const hit = hits.find(video => video.id === id);
  if (!hit) {
    throw new Error("Pixabay no longer offers this clip");
  }

  const scratch = await mkdtemp(path.join(directory, "normalize-"));
  const clip = await prepareClip({ hit, scene, cache: directory, scratch, libraryDir: directory });
  const manifest = path.join(directory, "clip.json");
  await writeFile(manifest, JSON.stringify(clip));
  const receipt = execFileSync("python3", ["scripts/radio-library-release.py", "publish-import", "--library", directory]);
  const stored = JSON.parse(receipt);

  return stored;
}

async function importPendingClip({ sql, id }) {
  const [pending] = await sql`select scene from radio_clips where id = ${id} and status = 'pending'`;
  if (!pending) {
    return;
  }

  const directory = await mkdtemp(path.join(tmpdir(), "radio-import-"));
  try {
    const published = await prepareImport({ id, scene: pending.scene, directory });
    await sql`update radio_clips set seconds = ${published.seconds}, status = 'ready' where id = ${id} and status = 'pending'`;
  } catch (error) {
    await sql`update radio_clips set status = 'failed' where id = ${id} and status = 'pending'`;
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const id = Number(process.env.CLIP_ID);
const url = process.env.DB_URL || process.env.DATABASE_URL;
const validImport = Number.isSafeInteger(id) && id > 0 && url;
if (!validImport) {
  throw new Error("Missing radio import ID or database connection");
}

const localHost = new URL(url).hostname;
const ssl = ["localhost", "127.0.0.1", "[::1]"].includes(localHost) ? false : "require";
const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 30, ssl });
try {
  await importPendingClip({ sql, id });
} catch {
  console.error(`Radio import failed for Pixabay ${id}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
