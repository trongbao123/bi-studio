import { describe, expect, it, vi } from "vitest";

const drawImage = vi.fn<typeof import("./images").drawImage>().mockResolvedValue("gpt");
vi.mock("./images", () => ({ drawImage }));
vi.mock("./ffmpeg", async (orig) => ({ ...(await orig<typeof import("./ffmpeg")>()), ffmpeg: vi.fn(async () => undefined) }));

describe("thumbnail", () => {
  // Nạp render.ts (nặng) có lúc quá 5 giây khi chạy cả bộ song song.
  it("gửi kèm ảnh mẫu nam chính cho AI vẽ", { timeout: 30_000 }, async () => {
    const { thumbnail } = await import("./render");
    await thumbnail("/tmp/x", "prompt", "THÁCH ĐẤU", { name: "thumb-a", seed: 42, refs: ["/x/hero-ref.jpg"] });
    expect(drawImage).toHaveBeenCalledWith(expect.any(String), expect.any(String), expect.objectContaining({ refs: ["/x/hero-ref.jpg"] }));
  });
});

describe("AC-4 · ba thumbnail chuyện đời", () => {
  it("dựng đúng ba câu đã audit, không trích lại cụm từ từ tiêu đề", { timeout: 30_000 }, async () => {
    const { mkdtemp, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { lifeThumbnails } = await import("./render");
    const dir = await mkdtemp(join(tmpdir(), "life-audited-thumb-"));
    const captions = ["Tôi trở về sau 10 năm, vợ đóng cổng trước mặt tôi", "Tôi không bán nhà cho con", "Vợ vẫn đợi tôi sau 10 năm"];
    try {
      const thumbs = await lifeThumbnails({ dir, m: { thumbnailTextConfront: captions[0], thumbnailText: captions[1], thumbnailTextReversal: captions[2], thumbnailPrompt: "A man holds a photograph.", characterLook: "Vietnamese father", lifePublicationAudit: { status: "passed" } }, title: "10 năm sau, tôi trở về nhà", number: 8, log: vi.fn(), thumbnailRules: "Morning light" });
      expect(thumbs.map(thumb => thumb.caption)).toEqual(captions.map(caption => caption.toUpperCase()));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("AC-7 · thay chữ trên cùng ba ảnh có sẵn mà không gọi AI vẽ lại", { timeout: 30_000 }, async () => {
    const { mkdtemp, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { lifeThumbnails } = await import("./render");
    const { ffmpeg } = await import("./ffmpeg");
    const dir = await mkdtemp(join(tmpdir(), "life-same-photo-"));
    drawImage.mockClear();
    vi.mocked(ffmpeg).mockClear();
    const backgrounds = { a: "/source/face.jpg", b: "/source/gate.jpg", c: "/source/letter.jpg" };
    try {
      const thumbs = await lifeThumbnails({ dir, m: { thumbnailText: "Tôi không bán nhà cho con", thumbnailPrompt: "A father waits.", characterLook: "Vietnamese father", lifePublicationAudit: { status: "passed" } }, backgrounds, title: "10 năm sau, tôi trở về nhà", number: 8, log: vi.fn(), thumbnailRules: "Morning light" });
      expect(thumbs).toHaveLength(3);
      expect(drawImage).not.toHaveBeenCalled();
      expect(vi.mocked(ffmpeg).mock.calls.map(([args]) => args[1])).toEqual(Object.values(backgrounds));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("gửi bố cục và ánh sáng của bản học cho cả ba ảnh, giữ tiêu đề ở lớp chữ", { timeout: 30_000 }, async () => {
    const { mkdtemp, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { lifeThumbnails } = await import("./render");
    const dir = await mkdtemp(join(tmpdir(), "life-thumb-test-"));
    const title = "10 năm sau, con đóng sầm cổng";
    const thumbnailRules = "Lấy ánh sáng buổi sớm trên vai trái. Chữ ba dòng màu vàng viền đỏ.";
    drawImage.mockClear();
    try {
      const thumbs = await lifeThumbnails({ dir, m: { thumbnailText: "MẸ ÉP TÁI HỢP", thumbnailPrompt: "A man holds a torn photograph. Wide shot in a dark shrine. Top title in yellow letters.", characterLook: "Vietnamese father" }, title, number: 8, log: vi.fn(), thumbnailRules });
      expect(thumbs.map(thumb => thumb.id)).toEqual(["a", "b", "c"]);
      expect(drawImage).toHaveBeenCalledTimes(3);
      for (const [prompt] of drawImage.mock.calls) {
        expect(prompt).toContain("morning light");
        expect(prompt).not.toContain("Chữ ba dòng");
        expect(prompt).toContain("A man holds a torn photograph");
        expect(prompt).not.toContain("Top title");
        expect(prompt).not.toContain("YouTube thumbnail");
        expect(prompt).not.toContain(title);
        expect(prompt).not.toContain("wide shot in a dark shrine");
        expect(prompt).toMatch(/tight facial close-up/i);
        expect(prompt).toMatch(/daylight/i);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

it("giữ vật chứng, ngoại hình và chỉ lọc đúng chỉ dẫn bố cục", async () => {
  const { lifeThumbnailPhotoBrief } = await import("./life-thumb-photo");
  const scene = "He clutches the red land title deed. Mẹ đi chữa bệnh. Bà cầm tờ giấy có chữ ký của con. Mother heading to the market. A photographic portrait on the nightstand.";
  const cast = "Short dark hair.";
  const prompt = lifeThumbnailPhotoBrief({ id: "a", title: "10 năm về quê", cast, scene, rules: "", style: "Morning light. Top title in yellow letters." });
  expect(prompt).toContain("morning light");
  expect(prompt).not.toContain("yellow letters");
  for (const fact of ["land title deed", "chữa bệnh", "chữ ký", "heading to the market", "photographic portrait", "nightstand", "dark hair"]) {
    expect(prompt).toContain(fact);
  }
});

it("tách chỉ đạo ánh sáng tối mà vẫn nhận danh từ giấy tờ nhà", async () => {
  const { lifeThumbnailPhotoBrief } = await import("./life-thumb-photo");
  const scene = "Mother waits at the gate at night in heavy shadow. Gloomy dark room. He clutches the land title deeds. She holds the title of the house.";
  const prompt = lifeThumbnailPhotoBrief({id:"b", title:"10 năm trở về", cast:"", scene, rules:""});
  expect(prompt).toContain("Mother waits at the gate");
  expect(prompt).not.toMatch(/at night|heavy shadow|gloomy dark/i);
  expect(prompt).toContain("land title deeds");
  expect(prompt).toContain("title of the house");
});
