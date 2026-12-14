/** Một mẫu golden: tên file kết quả + hàm dựng chuỗi từ input cố định (không gọi AI, không I/O mạng). */
export type GoldenCase = {
  /** Tên mẫu, duy nhất, dùng làm tên file `<tên>.txt` trong thư mục golden private. */
  name: string;
  /** Dựng chuỗi prompt/luật từ input cố định. */
  run: () => string | Promise<string>;
};

/** Ghép nhiều chuỗi (system + user…) thành một đầu ra golden, có ranh giới để diff dễ đọc. */
export function joinGolden(parts: Record<string, string>): string {
  const sections = Object.entries(parts).map(([label, value]) => `=== ${label} ===\n${value}`);

  return sections.join("\n");
}
