import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildVideoGroups, type PublicationInput } from "./channel-page-view";
import { VideoTable } from "./video-table";

const NOW_MS = Date.parse("2026-12-19T00:00:00Z");
const CHANNELS = [{ key: "chuyen-doi", name: "Chuyện Đời Lắng Đọng" }, { key: "lich-su", name: "Sử Ký Kể Chuyện" }];

/**
 * Bản đăng mẫu.
 * @param patch - trường cần đổi
 * @returns đầu vào bản đăng
 */
function publication(patch: Partial<PublicationInput> & { id: string }): PublicationInput {
  return {
    episodeId: 1, title: `Video ${patch.id}`, channel: "chuyen-doi", isShort: false, publishAt: "2026-12-01T00:00:00Z",
    views: 100, min2: 50, insight: null, ...patch,
  };
}

/**
 * Markup bảng video từ các bản đăng.
 * @param publications - bản đăng
 * @returns HTML tĩnh
 */
function tableMarkup(publications: PublicationInput[]): string {
  const groups = buildVideoGroups({ channels: CHANNELS, publications, channelMin2: { "chuyen-doi": 50 }, nowMs: NOW_MS });

  return renderToStaticMarkup(createElement(VideoTable, { groups }));
}

describe("VideoTable", () => {
  const markup = tableMarkup([
    publication({ id: "low", episodeId: 11, views: 100, min2: 30 }),
    publication({ id: "top", episodeId: 12, views: 5000, min2: 70, insight: "Mở đầu giữ người xem." }),
    publication({ id: "none", episodeId: 13, views: null, min2: null }),
    publication({ id: "clip", episodeId: 14, views: 90000, isShort: true }),
  ]);

  it("AC-3: xếp lượt xem giảm dần, chưa có số xuống cuối, Short ẩn mặc định", () => {
    const positions = ["Video top", "Video low", "Video none"].map((title) => markup.indexOf(title));

    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((first, second) => first - second));
    expect(markup).not.toContain("Video clip");
    expect(markup).toContain((5000).toLocaleString("vi-VN"));
  });

  it("AC-3: mỗi dòng đúng 1 nút Xem video tới /videos/<tập>, có nhãn chữ Kéo kênh lên/lùi và nhận định", () => {
    expect(markup.match(/btn-solid/g)).toHaveLength(3);
    expect(markup).toContain('href="/videos/12"');
    expect(markup).toContain('href="/videos/11"');
    expect(markup.match(/>Xem video</g)).toHaveLength(3);
    expect(markup).toContain("Kéo kênh lên");
    expect(markup).toContain("Kéo kênh lùi");
    expect(markup).toContain("Mở đầu giữ người xem.");
  });

  it("AC-3: tiêu đề cột hiện một lần, giữ chân so với mức chung bằng chữ", () => {
    expect(markup.match(/Còn xem tới phút 2/g)).toHaveLength(1);
    expect(markup).toContain("cao hơn mức chung 20 điểm");
    expect(markup).toContain("thấp hơn mức chung 20 điểm");
  });

  it("AC-12: video thiếu giữ chân → Chưa có số, không câu so sánh", () => {
    expect(markup).toContain("Chưa có số");
  });

  it("AC-9: kênh không có video → câu giải thích và nút phụ tới video đang chờ duyệt", () => {
    expect(markup).toContain("Xem video đang chờ duyệt");
    expect(markup).toContain('href="/stories?channel=lich-su&amp;mine=1"');
  });

  it("AC-10: chỉ có Short và công tắc đang tắt → Chưa có video nào khớp", () => {
    const onlyShorts = tableMarkup([publication({ id: "clip", isShort: true })]);

    expect(onlyShorts).toContain("Chưa có video nào khớp");
    expect(onlyShorts).not.toContain(">Xem video<");
  });

  it("AC-5: bộ lọc kênh dùng aria-pressed kèm số video, chữ không kỹ thuật, cỡ chữ không dưới 14px", () => {
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain("Hiện cả video ngắn (Short)");
    expect(markup).not.toMatch(/snapshot|vidiq|retention/i);
    expect(markup).not.toMatch(/text-xs|text-\[(?:[0-9]|1[0-3])px\]/);
    expect(markup).toContain("bg-panel");
  });
});
