import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { imageReplacementSchema } from "./edl-edit";

export const MAX_MANUAL_IMAGE_BYTES = 300_000;
type ImageAssetName = z.infer<typeof imageReplacementSchema> & { kind: "asset" };

export function manualImageExtension(bytes: Uint8Array): "jpg" | "png" | "webp" | null {
  const header = Buffer.from(bytes.subarray(0, 12));
  if (header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpg";
  if (header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (header.subarray(0, 4).toString() === "RIFF" && header.subarray(8, 12).toString() === "WEBP") return "webp";
  return null;
}

type ImageAssetScope = { videoId: number; sourceAssetId: number; replacement: ImageAssetName };

function imageSettingKey({ videoId, sourceAssetId, replacement }: ImageAssetScope): string {
  return `edl_image:${videoId}:${sourceAssetId}:${replacement.name}`;
}

export async function saveManualImage(input: ImageAssetScope & { bytes: Uint8Array }): Promise<void> {
  const key = imageSettingKey(input);
  await db().insert(appSettings).values({ key, value: encrypt(Buffer.from(input.bytes).toString("base64")) });
}

/** Ảnh đã tải chỉ dùng được trên video và bản nguồn lúc tải. */
export async function loadManualImage(imageScope: ImageAssetScope): Promise<Buffer> {
  const key = imageSettingKey(imageScope);
  const [image] = await db().select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key));
  if (typeof image?.value !== "string") throw new Error("Không tìm thấy ảnh đã tải trong bản nguồn.");
  const bytes = Buffer.from(decrypt(image.value), "base64");
  if (bytes.length > MAX_MANUAL_IMAGE_BYTES || `.${manualImageExtension(bytes)}` !== imageScope.replacement.name.slice(imageScope.replacement.name.lastIndexOf("."))) {
    throw new Error("Ảnh đã tải không còn hợp lệ.");
  }
  return bytes;
}
