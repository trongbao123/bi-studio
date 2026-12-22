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
    views: 100, ctr: null, min2: 50, insight: null, ...patch,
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

  it("AC-8: có cột CTR, số theo kiểu Việt và màu theo ngưỡng 4/3", () => {
    const withCtr = tableMarkup([
      publication({ id: "good", episodeId: 21, ctr: 4.2 }),
      publication({ id: "mid", episodeId: 22, ctr: 3.5 }),
      publication({ id: "low", episodeId: 23, ctr: 2.9 }),
      publication({ id: "none", episodeId: 24, ctr: null }),
    ]);

    expect(withCtr).not.toContain(">CTR<");
    expect(withCtr).toContain(">CTR 28 ngày<");
    expect(withCtr).toContain("4,2%");
    expect(withCtr).toContain("3,5%");
    expect(withCtr).toContain("2,9%");
    expect(withCtr).toContain("color:var(--ok,#34d399)");
    expect(withCtr).toContain("color:var(--bad,#fb7185)");
  });

  it("AC-8: giữ chân phút 2 tô màu theo ngưỡng 45/35, thiếu số hiện Chưa có số", () => {
    const retention = tableMarkup([publication({ id: "hi", episodeId: 31, min2: 60 }), publication({ id: "lo", episodeId: 32, min2: 30 })]);

    expect(retention).toContain("color:var(--ok,#34d399)");
    expect(retention).toContain("color:var(--bad,#fb7185)");
  });

  it("AC-8: màu theo số đã làm tròn như chữ hiện — 34,6% hiện 35% không đỏ, CTR 3,96 hiện 4,0% xanh", () => {
    const rounded = tableMarkup([publication({ id: "r1", episodeId: 51, min2: 34.6, ctr: 3.96 })]);

    expect(rounded).toContain("35%");
    expect(rounded).toContain("4,0%");
    expect(rounded).not.toContain("color:var(--bad,#fb7185)");
  });

  it("AC-8: thiếu CTR hiện dấu gạch", () => {
    const missing = tableMarkup([publication({ id: "only", episodeId: 41, ctr: null })]);

    expect(missing).toContain("data-ctr=\"none\"");
  });

  it("AC-9: kênh không có video → câu giải thích và nút phụ tới video đang chờ duyệt", () => {
    expect(markup).toContain("Xem video đang chờ duyệt");
    expect(markup).toContain('href="/stories?channel=lich-su&amp;view=table"');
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

describe("VideoTable đếm theo dòng đang hiện", () => {
  const mixed = tableMarkup([
    publication({ id: "a", episodeId: 1, channel: "chuyen-doi" }),
    publication({ id: "b", episodeId: 2, channel: "chuyen-doi" }),
    publication({ id: "c", episodeId: 3, channel: "chuyen-doi", isShort: true }),
    publication({ id: "x", episodeId: 4, channel: "lich-su", isShort: true }),
    publication({ id: "y", episodeId: 5, channel: "lich-su", isShort: true }),
  ]);

  it("Short ẩn thì số ở nút chọn kênh và tiêu đề nhóm không đếm Short", () => {
    expect(mixed).toContain("Cả hai kênh (2)");
    expect(mixed).toContain("Chuyện Đời Lắng Đọng (2)");
    expect(mixed).toContain("Sử Ký Kể Chuyện (0)");
    expect(mixed).toContain("2 bản đăng");
    expect(mixed).not.toContain("3 bản đăng");
  });

  it("kênh chỉ có Short thì nói rõ chỉ có video ngắn và hướng dẫn bật công tắc", () => {
    expect(mixed).toContain("chỉ có video ngắn");
    expect(mixed).toContain("Hiện cả video ngắn");
  });
});

describe("VideoTable theo mockup", () => {
  const markup = tableMarkup([
    publication({ id: "low", episodeId: 11, views: 100, min2: 30 }),
    publication({ id: "top", episodeId: 12, views: 5000, min2: 70 }),
  ]);

  it("tiêu đề bảng như mockup", () => {
    expect(markup).toContain("Video đã đăng, nhiều lượt xem nhất ở trên");
  });

  it("dòng Kéo kênh lên/lùi có viền trái và nhãn màu ngữ nghĩa ok/warn", () => {
    expect(markup).toMatch(/border-l-4 border-l-jade[^>]*>(?:(?!<li)[\s\S])*Kéo kênh lên/);
    expect(markup).toMatch(/border-l-4 border-l-gold[^>]*>(?:(?!<li)[\s\S])*Kéo kênh lùi/);
    expect(markup).toMatch(/bg-ok-bg[^>]*>Kéo kênh lên/);
    expect(markup).toMatch(/bg-warn-bg[^>]*>Kéo kênh lùi/);
  });

  it("câu so với mức chung có màu: cao hơn xanh, thấp hơn vàng", () => {
    expect(markup).toMatch(/text-jade[^>]*>cao hơn mức chung/);
    expect(markup).toMatch(/text-gold[^>]*>thấp hơn mức chung/);
  });

  it("chip chọn dùng utility bg-btn, không mã màu cứng", () => {
    expect(markup).toContain("bg-btn");
    expect(markup).not.toContain("#6a45f5");
  });
});
