import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { DirectorShot, Edl } from "@/lib/crew/edl";
import { qcWindowKey } from "@/lib/crew/qc-cache";
import type { Cue } from "../text";

const digestMemo = new Map<string, string>();

/** sha256 NỘI DUNG file (nhớ theo đường dẫn + size + mtime để vòng sửa không băm lại file không đổi); file mất → "missing". */
export async function fileDigest(file: string): Promise<string> {
  const fileStat = await stat(file).catch(() => null);
  if (!fileStat) return "missing";
  const memoKey = `${file}|${fileStat.size}|${fileStat.mtimeMs}`;
  const known = digestMemo.get(memoKey);
  if (known) return known;
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  const digest = hash.digest("hex");
  digestMemo.set(memoKey, digest);
  return digest;
}

/** Gộp digest nội dung của nhiều file thành 1 chuỗi (giữ thứ tự). */
export async function filesDigest(files: readonly string[]): Promise<string> {
  return (await Promise.all(files.map(fileDigest))).join(",");
}

/** Digest media của từng shot trong `shotIds` — dùng làm phần "nội dung ảnh/clip" của khoá cache QC. */
export async function shotMediaDigests(shotIds: readonly string[], filesOf: (shotId: string) => readonly string[]): Promise<Map<string, string>> {
  return new Map(await Promise.all(shotIds.map(async (id) => [id, await filesDigest(filesOf(id))] as const)));
}

/** Phần không đổi theo cửa sổ của khoá cache QC trong 1 vòng sửa. */
export type QcKeyScope = {
  videoId: number; edl: Edl; shots: DirectorShot[]; cues: Cue[]; coldSeconds: number;
  mediaFilesOf?: (shotId: string) => readonly string[]; audioFiles?: readonly string[];
};

/** Cửa sổ QC theo giây trên file. */
export type QcKeyWindow = { from: number; to: number };

/** Khoá cache QC của 1 cửa sổ, kèm hash nội dung ảnh/clip + tiếng HIỆN TẠI (vẽ lại ảnh/đổi tiếng → khoá đổi). */
export async function qcKeyForWindow(scope: QcKeyScope, window: QcKeyWindow, context: string): Promise<string> {
  const { mediaFilesOf, audioFiles, ...rest } = scope;
  return qcWindowKey({
    ...rest, window, context,
    media: mediaFilesOf ? await shotMediaDigests(scope.shots.map((shot) => shot.id), mediaFilesOf) : undefined,
    audio: audioFiles ? await filesDigest(audioFiles) : undefined,
  });
}
