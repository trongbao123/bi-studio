// Cảnh tranh tư liệu: tìm tranh/bản khắc cổ trên Wikimedia Commons (giấy phép tự do, đúng đề tài), lia máy chậm,
// tông giấy cũ. Không có tranh hợp thì bên gọi cho AI vẽ và đóng nhãn "Minh họa".
import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { Grade } from "@/lib/crew/channel-style";
import type { EdlShot } from "@/lib/crew/edl";
import type { Shot } from "@/lib/story/storyboard";
import { WIKI_USER_AGENT } from "@/lib/story/wiki-api";
import { ffmpeg } from "./ffmpeg";
import { cameraFilter, gradeFilter } from "./scene-grade";

export const ART_W = 1920;
export const ART_H = 1080;
export const ART_FPS = 25;
const MIN_ART_SCENE_SECONDS = 0.5;

/** Ảnh dùng cho một cảnh; `synthetic` = AI vẽ, phải đóng nhãn "Minh họa". `model`: AI đã vẽ (chỉ có khi `synthetic`) — vai image-artist ghi vào crew_jobs. */
export type ArtImage = { file: string; title: string; url: string; license: string; artist: string; synthetic: boolean; model?: string };

export type ArtPromptInput = {
  /** Tả tranh do đạo diễn viết (`artPrompt`) hoặc từ khoá tìm tranh khi thiếu. */
  subject: string;
  /** Bối cảnh của đề tài lấy từ metadata (tiêu đề chương + chủ đề hồ sơ), vd "Quang Trung Đại Phá Quân Thanh: Mùa Xuân Năm 1789". */
  setting: string;
  /** Lời đọc của cảnh — ảnh phải thể hiện đúng chủ thể của câu này. */
  narration?: string;
};

/**
 * Prompt vẽ ảnh minh hoạ cho video lịch sử. Có ràng buộc BẮT BUỘC về bối cảnh: không có nó AI vẽ mặc định lính châu Âu
 * thế kỷ 16–17 (mũ morion) cho cả truyện Tây Sơn – nhà Thanh 1789 (video #10094), và vẽ cảnh "voi giẫm" mà không có voi.
 */
export function historyArtPrompt({ subject, setting, narration }: ArtPromptInput): string {
  const scene = narration?.trim()
    ? ` The picture MUST clearly show the main subject of this narration line (every animal, place, structure or action it names): "${narration.trim()}".`
    : "";
  return `${subject}.${scene} MANDATORY HISTORICAL SETTING: ${setting}. Draw only the people, clothing, armour, weapons, flags, boats, buildings and landscape of exactly that time, place and culture. Do NOT use European costume, armour or weapons (no morion or conquistador helmets, plumed or wide-brimmed hats, ruffs, breastplates, muskets) unless the setting itself is European; for Vietnam and China use period East-Asian dress and arms. Style: old woodblock print / engraving, aged paper, muted sepia, no text, no modern objects.`;
}

/** Ảnh hẹp hơn ngần này vỡ hình khi phóng lên 1080p. */
const MIN_ART_WIDTH = 900;
/** Chủ kênh: "video tao gửi đâu cần ảnh hiện vật" — loại ảnh chụp hiện đại, tượng đài, trong bảo tàng. */
const MODERN_PHOTO = /statue|tượng|monument|đài tưởng niệm|temple|đền thờ|lăng|museum|bảo tàng|IMG[_\s]?\d|DSC[_\s]?\d|\d{8}_\d{6}/i;
/** Chỉ nhận giấy phép tự do (PD, CC0, CC BY, CC BY-SA) — NC/ND không dùng được cho kênh kiếm tiền. */
const FREE_LICENSE = /public domain|^pd(-|$)|cc0|cc[- ]by(-sa)?[- ]?\d/i;
const RESTRICTED_LICENSE = /\bnc\b|\bnd\b|non[- ]commercial|no derivative|fair use/i;
const SEARCH_LIMIT = "12";
/** Ảnh tải về nhỏ hơn ngần này là trang lỗi, không phải ảnh. */
const MIN_ART_BYTES = 10_000;

export type ArtCandidate = { title: string; license: string; width: number };

/** Ảnh dùng được: không phải ảnh chụp hiện đại, đúng đề tài, giấy phép tự do, đủ to. */
export function isUsableArtwork(candidate: ArtCandidate, topicTerms: string[]): boolean {
  if (MODERN_PHOTO.test(candidate.title)) return false;
  if (!FREE_LICENSE.test(candidate.license) || RESTRICTED_LICENSE.test(candidate.license)) return false;
  if (candidate.width < MIN_ART_WIDTH) return false;
  const title = candidate.title.toLowerCase();
  return topicTerms.some((term) => title.includes(term.toLowerCase()));
}

type CommonsPage = {
  title: string;
  imageinfo?: { thumburl?: string; width: number; extmetadata?: Record<string, { value: string }> }[];
};

export type ArtworkRequest = { query: string; topicTerms: string[]; dir: string; want: number };

/**
 * Tìm và tải tối đa `want` tranh tư liệu đúng đề tài; Commons tra xong và không có tranh nào hợp → mảng rỗng.
 * Lỗi mạng/HTTP (vd 429 Commons) thì NÉM (không tự nuốt thành mảng rỗng như trước — C1 review round 2): bên
 * gọi (`artFor`, `pickSceneRenderer`) đã có catch-all coi lỗi này là `transientFailure`, không cất `scene.json`
 * — nuốt lỗi ở đây thì ảnh AI vẽ thay thế bị cất VĨNH VIỄN dù Commons chỉ hỏng tạm (đúng lớp lỗi video #10000).
 */
export async function pickArtwork({ query, topicTerms, dir, want }: ArtworkRequest): Promise<ArtImage[]> {
  const params = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrsearch: `${query} filetype:bitmap`, gsrnamespace: "6", gsrlimit: SEARCH_LIMIT,
    prop: "imageinfo", iiprop: "url|extmetadata|size", iiurlwidth: String(ART_W),
  });
  const searchResponse = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { "User-Agent": WIKI_USER_AGENT } });
  if (!searchResponse.ok) throw new Error(`Commons tìm tranh "${query}" lỗi HTTP ${searchResponse.status}`);
  const found = (await searchResponse.json()) as { query?: { pages?: Record<string, CommonsPage> } };
  const picked: ArtImage[] = [];
  for (const candidate of Object.values(found?.query?.pages ?? {})) {
    if (picked.length >= want) break;
    const info = candidate.imageinfo?.[0];
    const license = info?.extmetadata?.LicenseShortName?.value ?? "";
    if (!info?.thumburl || !isUsableArtwork({ title: candidate.title, license, width: info.width }, topicTerms)) continue;
    const file = path.join(dir, `art-${picked.length}.jpg`);
    const data = await fetch(info.thumburl, { headers: { "User-Agent": WIKI_USER_AGENT } })
      .then(async (res) => (res.ok ? Buffer.from(await res.arrayBuffer()) : null))
      .catch(() => null);
    if (!data || data.length < MIN_ART_BYTES) continue;
    await writeFile(file, data);
    picked.push({
      file,
      title: candidate.title,
      url: `https://commons.wikimedia.org/wiki/${encodeURIComponent(candidate.title.replace(/ /g, "_"))}`,
      license,
      artist: (info.extmetadata?.Artist?.value ?? "").replace(/<[^>]+>/g, "").trim(),
      synthetic: false,
    });
  }
  return picked;
}

/** Dòng ghi công cho mô tả video (bắt buộc với CC BY / CC BY-SA). */
export function artCredits(images: ArtImage[]): string {
  const real = images.filter((a) => !a.synthetic);
  const lines = real.map((a) => `- ${a.title} — ${a.artist || "không rõ tác giả"} — ${a.license} — ${a.url}`);
  const note = images.some((a) => a.synthetic) ? "\nCác khung có chữ “Minh họa” là tranh do AI vẽ, không phải ảnh tư liệu." : "";
  return `${lines.length ? `Tranh/ảnh tư liệu (Wikimedia Commons):\n${lines.join("\n")}` : ""}${note}`.trim();
}

const GRAIN = "noise=alls=5:allf=t,vignette=PI/4.5";
const FONT = path.resolve("pipeline/fonts/BeVietnamPro-Bold.ttf");
const filterPath = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:");

/** Tông màu mặc định khi chưa có EDL (Film Editor chưa chạy hoặc kênh khác) — khớp SEPIA hiện tại của kênh lịch sử. */
const DEFAULT_GRADE: Grade = "sepia_warm";

const CAMERA_HOLD: EdlShot["camera"] = { move: "hold", zoomFrom: 1, zoomTo: 1.02 };
const CAMERA_PUSH: EdlShot["camera"] = { move: "push_in", zoomFrom: 1.03, zoomTo: 1.12 };
const CAMERA_PAN: EdlShot["camera"] = { move: "pan_right", zoomFrom: 1.12, zoomTo: 1.12 };

/** Máy quay mặc định khi chưa có EDL — suy từ `Shot.camera` (đạo diễn) đúng như hành vi cameraMove cũ. */
function cameraFromShot(camera: Shot["camera"]): EdlShot["camera"] {
  if (camera === "push") return CAMERA_PUSH;
  if (camera === "pan") return CAMERA_PAN;
  return CAMERA_HOLD;
}

export type ArtScene = { shot: Shot; art: ArtImage; out: string; camera?: EdlShot["camera"]; grade?: Grade };

/**
 * Dựng cảnh tranh: tranh trên nền mờ của chính nó, máy quay theo EDL (Film Editor) — không có EDL thì suy từ
 * `shot.camera`/tông sepia mặc định — tông giấy cũ; ảnh AI có nhãn "Minh họa".
 */
export async function renderArtScene({ shot, art, out, camera, grade }: ArtScene) {
  const seconds = Math.max(MIN_ART_SCENE_SECONDS, shot.end - shot.start);
  const frames = Math.round(seconds * ART_FPS);
  const label = artIllustrationLabel(art.synthetic);
  // Tông màu là phép màu tuyến tính trên ảnh TĨNH → làm một lần trước zoompan thay vì cho từng khung; hạt + vignette vẫn theo khung.
  const stages = [
    "overlay=(W-w)/2:(H-h)/2",
    gradeFilter(grade ?? DEFAULT_GRADE),
    `scale=${ART_W * 2}:${ART_H * 2}`,
    cameraFilter(camera ?? cameraFromShot(shot.camera), frames, ART_W, ART_H),
    GRAIN,
  ].filter(Boolean);
  const graph = ["[0:v]split[bg][fg]", `[bg]scale=${ART_W}:${ART_H}:force_original_aspect_ratio=increase,crop=${ART_W}:${ART_H},boxblur=30:3,eq=brightness=-0.12[blur]`, `[fg]scale=${ART_W}:${ART_H}:force_original_aspect_ratio=decrease[sharp]`, `[blur][sharp]${stages.join(",")}${label},format=yuv420p[v]`].join(";");
  await ffmpeg(["-loop", "1", "-i", art.file, "-filter_complex", graph, "-map", "[v]", "-t", String(seconds), "-r", String(ART_FPS), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out]);
}

function artIllustrationLabel(synthetic: boolean): string {
  return synthetic
    ? `,drawtext=fontfile='${filterPath(FONT)}':text='Minh họa':fontsize=30:fontcolor=white@0.85:box=1:boxcolor=black@0.45:boxborderw=12:x=w-tw-40:y=40`
    : "";
}

type AnimatedArtScene = ArtScene & { clip: string };

/** Preserve scene timing and attribution when a static image is replaced by a short clip. */
export async function renderAnimatedArtScene({ shot, art, clip, out, grade }: AnimatedArtScene): Promise<void> {
  const seconds = Math.max(MIN_ART_SCENE_SECONDS, shot.end - shot.start);
  const stages = [
    `fps=${ART_FPS}`,
    `scale=${ART_W}:${ART_H}:force_original_aspect_ratio=increase`,
    `crop=${ART_W}:${ART_H}`,
    `tpad=stop_mode=clone:stop_duration=${seconds}`,
    gradeFilter(grade ?? DEFAULT_GRADE),
  ].filter(Boolean);
  const filter = `${stages.join(",")}${artIllustrationLabel(art.synthetic)},format=yuv420p`;
  await ffmpeg(["-i", clip, "-vf", filter, "-t", String(seconds), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out]);
}

/** Ảnh đã vẽ AI (đếm theo model) và ảnh tư liệu Commons của cả video — vai archivist/image-artist ghi vào crew_jobs. */
export function artBreakdown(images: ArtImage[]) {
  const ai = images.filter((i) => i.synthetic);
  const byModel = new Map<string, number>();
  for (const img of ai) byModel.set(img.model ?? "?", (byModel.get(img.model ?? "?") ?? 0) + 1);
  return { aiCount: ai.length, aiByModel: [...byModel], commonsCount: images.length - ai.length };
}
