const SHARED_SECOND_LEVELS = new Set(["com", "net", "org", "edu", "gov", "co"]);
const COUNTRY_CODE_LENGTH = 2;
const PLAIN_SITE_LABELS = 2;
const SUFFIXED_SITE_LABELS = 3;

/**
 * Rút tên trang từ tên máy, để www và m của cùng một báo không tính là hai nguồn.
 * @param hostname - tên máy của địa chỉ
 * @returns hai nhãn cuối, hoặc ba khi đuôi dạng com.vn
 */
export function siteOf(hostname: string): string {
  const labels = hostname.toLowerCase().split(".").filter(Boolean);
  const [second = "", last = ""] = labels.slice(-2);
  const isCountrySuffix = last.length === COUNTRY_CODE_LENGTH && SHARED_SECOND_LEVELS.has(second);
  const kept = isCountrySuffix ? SUFFIXED_SITE_LABELS : PLAIN_SITE_LABELS;
  const site = labels.slice(-kept).join(".");

  return site;
}
