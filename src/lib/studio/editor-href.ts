import { EDITOR_QUERY_KEYS, LEGACY_EDITOR_FLAG, LEGACY_EDITOR_FLAG_ON } from "./constants/editor-href.constant";

/** Giá trị query của trang như Next đưa vào `searchParams`. */
export type EditorSearch = Record<string, string | string[] | undefined>;

/** Bản xuất và cảnh muốn mở sẵn. */
export interface EditorLinkQuery {
  /** Bản xuất theo cách gọi cũ (`?v=`). */
  v?: number;
  /** Bản xuất theo cách gọi mới (`?asset=`). */
  asset?: number;
  /** Cảnh cần chọn sẵn. */
  shot?: string;
}

/** Đích cần mở màn chỉnh video. */
export interface VideoEditorLink {
  /** Video cần chỉnh. */
  videoId: number;
  /** Video thuộc series Chuyện đời. */
  life: boolean;
  /** Bản xuất và cảnh muốn mở sẵn. */
  query?: EditorLinkQuery;
}

/** Ghép query theo thứ tự cố định, bỏ tham số trống. */
function queryString(query: EditorLinkQuery | undefined): string {
  const params = new URLSearchParams();
  for (const key of EDITOR_QUERY_KEYS) {
    const value = query?.[key];
    if (value !== undefined) params.set(key, String(value));
  }
  const text = params.toString();

  return text ? `?${text}` : "";
}

/**
 * Đích mở màn chỉnh video.
 *
 * @param link - Video, loại video và bản xuất/cảnh muốn mở sẵn.
 * @returns Chuyện đời mở xưởng ngay tại `/videos/<id>`; kênh khác giữ `/studio/edit/<id>`; query theo thứ tự cố định, bỏ tham số trống.
 */
export function videoEditorHref({ videoId, life, query }: VideoEditorLink): string {
  const base = life ? `/videos/${videoId}` : `/studio/edit/${videoId}`;

  const path = `${base}${queryString(query)}`;

  return path;
}

/** Lối vào màn cũ cho video Chuyện đời, để xử lý nháp chưa áp dụng. */
export function legacyEditorHref(videoId: number): string {
  return `/studio/edit/${videoId}?${LEGACY_EDITOR_FLAG}=${LEGACY_EDITOR_FLAG_ON}`;
}

/** Lấy một giá trị chuỗi duy nhất của tham số. */
function singleValue(value: string | string[] | undefined): string | undefined {
  if (typeof value !== "string" || value === "") return undefined;

  return value;
}

/** Chỉ nhận mã bản xuất là số nguyên dương. */
function assetValue(value: string | string[] | undefined): number | undefined {
  const text = singleValue(value);
  if (text === undefined || !/^\d+$/.test(text)) return undefined;

  return Number(text);
}

/** Yêu cầu mở màn cũ cần quyết định chuyển hướng. */
interface LegacyRedirectRequest {
  /** Video đang mở. */
  videoId: number;
  /** Video thuộc series Chuyện đời. */
  life: boolean;
  /** Query của trang như Next đưa vào. */
  search: EditorSearch;
}

/** Đích chuyển hướng của màn cũ khi video là Chuyện đời; null để giữ màn cũ. */
export function legacyEditorRedirect({ videoId, life, search }: LegacyRedirectRequest): string | null {
  if (!life || singleValue(search[LEGACY_EDITOR_FLAG]) === LEGACY_EDITOR_FLAG_ON) return null;

  const query = { v: assetValue(search.v), asset: assetValue(search.asset), shot: singleValue(search.shot) };

  return videoEditorHref({ videoId, life, query });
}
