// Chọn cách dựng MỘT cảnh lịch sử, tự lùi cấp khi thiếu dữ liệu (3D → bản đồ 2D → thẻ chữ; tranh tư liệu → AI vẽ
// → thẻ chữ) — tách khỏi `history-render.ts` (vượt ngưỡng 400 dòng khi thêm vòng sửa QC Task 11) vì đây là
// logic chọn cảnh THUẦN theo nghĩa không phụ thuộc pipeline dựng cả video, chỉ cần `SceneRenderers` tiêm vào.
import type { ArtImage } from "./scene-art";
import type { EdlStyle } from "./scene-grade";
import type { Shot } from "@/lib/story/storyboard";
import type { GeoPoint } from "@/lib/story/geocode";

/** Các cách dựng cảnh (tiêm vào để test không chạy ffmpeg). */
export type SceneRenderers = {
  /** Trả false khi không dựng được cảnh 3D (hết giờ Kaggle, thiếu toạ độ) → lùi về bản đồ 2D. */
  terrain: (o: { shot: Shot; places: Map<string, GeoPoint>; dir: string; out: string }) => Promise<boolean>;
  map: (o: { shot: Shot; places: Map<string, GeoPoint>; dir: string; out: string } & EdlStyle) => Promise<void>;
  card: (o: { shot: Shot; out: string } & EdlStyle) => Promise<void>;
  art: (o: { shot: Shot; art: ArtImage; out: string } & EdlStyle) => Promise<void>;
  findArt: (o: { shot: Shot; dir: string }) => Promise<ArtImage[]>;
  drawArt: (o: { shot: Shot; dir: string }) => Promise<ArtImage>;
};

/** `transientPlaces`: địa danh của shot này lỗi mạng/HTTP TẠM THỜI lúc tra toạ độ (`geocodeAll`), KHÔNG phải
 * Nominatim đã kết luận thật "không có" — thiếu thì coi như không có địa danh nào tạm thời (mặc định rỗng). */
export type SceneJob = { shot: Shot; places: Map<string, GeoPoint>; transientPlaces?: ReadonlySet<string>; dir: string; out: string; renderers: SceneRenderers; style?: EdlStyle };
/**
 * Cảnh đã dựng: loại thật sự dùng (có thể khác loại đạo diễn chọn nếu phải lùi) + ảnh đã dùng (để ghi công).
 * `transientFailure` = true khi lùi cấp vì AI/mạng hỏng NGAY LÚC NÀY (hết lượt vẽ, timeout Commons…) — khác
 * lùi cấp ĐÚNG nghiệp vụ (không có artQuery/artPrompt, thiếu toạ độ đã biết). Chỉ cảnh KHÔNG transient mới được
 * cất vào `scene.json` (xem `history-scene-store.ts`) — cất cảnh transient thì lượt sau mãi dùng lại thẻ chữ
 * dù AI đã có lượt lại (video #10000: cả trăm thẻ chữ do đúng lỗi này).
 */
export type RenderedScene = { kind: Shot["kind"]; images: ArtImage[]; transientFailure: boolean };

/** Tên địa danh đạo diễn yêu cầu cho cảnh này (tuyến trước, không có thì điểm đơn). */
const requestedPlaces = (shot: Shot): string[] => shot.route ?? shot.places ?? [];

/** Địa danh của cảnh đã tra được toạ độ. */
const knownPlaces = (shot: Shot, places: Map<string, GeoPoint>) => requestedPlaces(shot).filter((name) => places.has(name));

/** Mặc định của `SceneJob.transientPlaces` khi bên gọi không biết/không cần phân biệt lỗi tạm thời. */
const EMPTY_PLACE_SET: ReadonlySet<string> = new Set();

/** Chữ tả tranh mà đạo diễn ghi cho cảnh; rỗng thì không tìm được mà cũng không vẽ được gì. */
const artSubject = (shot: Shot) => `${shot.artQuery ?? ""} ${shot.artPrompt ?? ""}`.trim();

/** Tranh tìm/vẽ được cho một cảnh, hoặc lý do chịu thua (`transientFailure` — xem `RenderedScene`). */
type ArtOutcome = { art: ArtImage | null; transientFailure: boolean };

/** Tranh tư liệu tìm được (rỗng nếu Commons tra xong và thật không có), hoặc tạm thời không tra được gì
 * (`transientFailure=true` — Commons lỗi mạng/429, xem `pickArtwork`). Lỗi KHÔNG được ném tiếp: bên gọi vẫn
 * phải thử `drawArt` thay (review round 3 — trước đó Commons lỗi tạm thời làm `artFor` bỏ qua `drawArt` luôn,
 * hồi quy so với main vốn cho AI vẽ thay khi Commons hỏng). */
async function findArtOrTransient({ shot, dir, renderers }: Pick<SceneJob, "shot" | "dir" | "renderers">): Promise<{ images: ArtImage[]; transientFailure: boolean }> {
  try {
    return { images: await renderers.findArt({ shot, dir }), transientFailure: false };
  } catch (e) {
    console.warn("⚠ Cảnh tranh: tìm tranh tư liệu lỗi tạm thời — thử AI vẽ thay:", e instanceof Error ? e.message : e);
    return { images: [], transientFailure: true };
  }
}

/**
 * Tranh cho một cảnh: tìm tranh cổ trước, không có (hoặc Commons lỗi tạm thời) thì nhờ AI vẽ. `art: null` khi
 * chịu thua cả hai — một cảnh không có tranh chỉ nên lùi về thẻ chữ, không được quyền giết cả job dựng 500+
 * cảnh. Commons lỗi tạm thời mà `drawArt` vẽ được vẫn trả `transientFailure=true` (xem `findArtOrTransient`):
 * cảnh đó không được cất, lượt sau thử lại Commons trước khi tốn lượt AI vẽ lần nữa.
 */
async function artFor({ shot, dir, renderers }: Pick<SceneJob, "shot" | "dir" | "renderers">): Promise<ArtOutcome> {
  if (!artSubject(shot)) {
    console.warn("⚠ Cảnh tranh không có artQuery lẫn artPrompt — lùi về thẻ chữ");
    return { art: null, transientFailure: false };
  }
  const found = await findArtOrTransient({ shot, dir, renderers });
  if (found.images[0]) return { art: found.images[0], transientFailure: found.transientFailure };
  try {
    const art = await renderers.drawArt({ shot, dir });
    return { art, transientFailure: found.transientFailure };
  } catch (e) {
    console.warn("⚠ Cảnh tranh: tìm và vẽ đều hỏng — lùi về thẻ chữ:", e instanceof Error ? e.message : e);
    return { art: null, transientFailure: true };
  }
}

/**
 * Dựng một cảnh, tự lùi cấp khi thiếu dữ liệu (3D → bản đồ 2D → thẻ chữ; tranh tư liệu → AI vẽ → thẻ chữ).
 * `style` (camera/grade) do bên gọi tính sẵn bằng `styleOverrideFor` (so EDL với `defaultEdl`) — thiếu thì
 * renderer tự giữ hành vi mặc định hôm nay (không zoompan/tông màu mới trên thẻ/bản đồ khi chưa có EDL thật).
 */
export async function pickSceneRenderer({ shot, places, transientPlaces = EMPTY_PLACE_SET, dir, out, renderers, style = {} }: SceneJob): Promise<RenderedScene> {
  if (shot.kind === "card") {
    await renderers.card({ shot: cardShotFor(shot), out, ...style });
    return { kind: "card", images: [], transientFailure: false };
  }
  if (shot.kind === "art") {
    const { art, transientFailure } = await artFor({ shot, dir, renderers });
    if (art) {
      await renderers.art({ shot, art, out, ...style });
      return { kind: "art", images: [art], transientFailure };
    }
    await renderers.card({ shot: cardShotFor(shot), out, ...style });
    return { kind: "card", images: [], transientFailure };
  }
  if (shot.kind === "terrain") {
    if (await renderers.terrain({ shot, places, dir, out })) return { kind: "terrain", images: [], transientFailure: false };
    const route = (shot.route ?? shot.places ?? []).join(" → ");
    throw new Error(`Chưa dựng được cảnh địa hình 3D ${shot.start.toFixed(1)}–${shot.end.toFixed(1)}s (${route}). Kiểm tra tọa độ và nhật ký dựng địa hình.`);
  }
  if (knownPlaces(shot, places).length < 2) {
    await renderers.card({ shot: cardShotFor(shot), out, ...style });
    // Lùi cấp vì Nominatim lỗi mạng/HTTP TẠM THỜI lúc tra toạ độ (C1 review round 2) — khác lùi cấp ĐÚNG
    // nghiệp vụ (địa danh thật không tra được) — xem TSDoc `RenderedScene.transientFailure`.
    const transientFailure = requestedPlaces(shot).some((name) => transientPlaces.has(name));
    return { kind: "card", images: [], transientFailure };
  }
  await renderers.map({ shot, places, dir, out, ...style });
  return { kind: "map", images: [], transientFailure: false };
}

/** Chữ tiêu đề thẻ lùi cấp tối đa — dài hơn thì cắt ở ranh giới từ. */
const FALLBACK_CARD_CHARS = 42;

/** Cắt ở ranh giới từ, không vượt `max` ký tự. */
function clipAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1).replace(/\s+\S*$/, "");
  return (cut || text.slice(0, max)).replace(/[\s,;:–—]+$/, "");
}

/**
 * Thẻ chữ cho cảnh phải lùi cấp (tranh/bản đồ thiếu dữ liệu): đạo diễn không viết `title` cho các cảnh đó nên thẻ ra vệt đỏ trống
 * (video #10094). Lấy chữ theo thứ tự: tiêu đề → dòng phụ → địa danh đầu → lời đọc của cảnh. Không có gì thì giữ nguyên (thẻ chỉ có nền giấy).
 */
export function cardShotFor(shot: Shot): Shot {
  if (shot.title?.trim()) return shot;
  const place = (shot.route ?? shot.places ?? [])[0]?.split(",")[0].trim();
  const text = shot.subtitle?.trim() || place || shot.narration?.trim() || "";
  if (!text) return shot;
  return { ...shot, title: clipAtWord(text, FALLBACK_CARD_CHARS), subtitle: undefined };
}
