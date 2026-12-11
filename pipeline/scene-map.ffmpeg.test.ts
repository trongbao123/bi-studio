import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Shot } from "@/lib/story/storyboard";
import { duration, ffmpeg, ffmpegBytes, ffmpegStdin } from "./ffmpeg";
import { baseLayersSvg, LABEL_MIN_GAP, layoutLabels, MAP_PALETTE, mapEncodeGraph, mapFrameSvg, MAP_FPS, MAP_H, MAP_W, type MapFrame } from "./scene-map";

const places = new Map([
  ["Tam Điệp, Ninh Bình", { lat: 20.15, lon: 105.9 }],
  ["Ngọc Hồi, Hà Nội", { lat: 20.94, lon: 105.84 }],
  ["Thăng Long, Hà Nội", { lat: 21.03, lon: 105.84 }],
]);

const shot: Shot = {
  kind: "map",
  from: 0,
  to: 2,
  start: 0,
  end: 6,
  camera: "hold",
  sfx: ["drum"],
  title: "ĐÊM 30 TẾT · 1789",
  subtitle: "QUÂN TÂY SƠN TIẾN RA BẮC",
  places: [...places.keys()],
  route: ["Tam Điệp, Ninh Bình", "Ngọc Hồi, Hà Nội", "Thăng Long, Hà Nội"],
  battles: ["Ngọc Hồi, Hà Nội"],
};

const shapes = { land: [[[105, 20], [106, 20], [106, 21], [105, 21]]], rivers: [[[105.5, 20], [105.6, 21]]], coast: [[[106, 20], [106, 21]]] };
const frame = (t: number): MapFrame => ({ shot, places, shapes, t, sprites: {} });

describe("khung hình cảnh bản đồ", () => {
  it("đầu cảnh chưa hiện địa danh cuối tuyến, cuối cảnh hiện đủ mọi địa danh", () => {
    expect(mapFrameSvg(frame(0))).not.toContain("THĂNG LONG");
    const last = mapFrameSvg(frame(shot.end));
    for (const name of ["TAM ĐIỆP", "NGỌC HỒI", "THĂNG LONG"]) expect(last).toContain(name);
  });

  it("không sinh toạ độ hỏng", () => {
    for (const t of [0, 1.5, 3, 4.5, 6]) expect(mapFrameSvg(frame(t))).not.toContain("NaN");
  });

  it("dùng bảng màu trầm của kênh và có thẻ chữ, hộp chữ đáy", () => {
    const svg = mapFrameSvg(frame(shot.end));
    expect(svg).toContain(MAP_PALETTE.route);
    expect(svg).toContain(MAP_PALETTE.sea);
    expect(svg).toContain("ĐÊM 30 TẾT · 1789");
    expect(svg).toContain("QUÂN TÂY SƠN TIẾN RA BẮC");
  });

  it("cảnh có giao chiến thì nổ ở đúng nơi, cảnh không có thì không nổ", () => {
    expect(mapFrameSvg(frame(shot.end))).toContain("data-burst");
    expect(mapFrameSvg({ ...frame(shot.end), shot: { ...shot, battles: [] } })).not.toContain("data-burst");
  });

  it("trận ngoài tuyến (geocode lệch xa) không vẽ — tránh resvg panic abort cả run (run 46604338259)", () => {
    const far = new Map([...places, ["Đống Đa, Hà Nội", { lat: 16, lon: 108 }]]);
    const svg = mapFrameSvg({ ...frame(shot.end), places: far, shot: { ...shot, battles: ["Đống Đa, Hà Nội"] } });
    expect(svg).not.toContain("data-burst");
  });

  it("lính giấy chỉ hiện khi có sprite, và nhúng bằng ảnh", () => {
    expect(mapFrameSvg(frame(3))).not.toContain("<image");
    const withSprite = mapFrameSvg({ ...frame(3), sprites: { infantry: "data:image/png;base64,AAA" } });
    expect(withSprite).toContain('href="data:image/png;base64,AAA"');
  });
});

describe("nhãn địa danh không đè nhau", () => {
  // Như thực tế: một điểm xa (Tam Điệp) kéo khung rộng ra, 4 điểm Hà Nội dồn lại sát nhau.
  const near = new Map([
    ["Tam Điệp, Ninh Bình", { lat: 20.1537, lon: 105.9075 }],
    ["Hà Hồi, Hà Nội", { lat: 20.8989, lon: 105.848 }],
    ["Ngọc Hồi, Hà Nội", { lat: 20.9451, lon: 105.8443 }],
    ["Đống Đa, Hà Nội", { lat: 21.0121, lon: 105.8245 }],
    ["Thăng Long, Hà Nội", { lat: 21.0363, lon: 105.8403 }],
  ]);
  const crowded: Shot = { ...shot, places: [...near.keys()], route: [...near.keys()], battles: [] };

  it("các nhãn sát nhau được đẩy ra, cách nhau tối thiểu theo chiều dọc", () => {
    const laid = layoutLabels([...near.keys()].map((name, i) => ({ name, x: 900, y: 500 + i * 6, capital: i === 3, opacity: 1 })));
    const ys = laid.map((l) => l.labelY).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(LABEL_MIN_GAP);
  });

  it("nhãn bị đẩy xa thì có đường nối về đúng chấm địa danh", () => {
    const svg = mapFrameSvg({ ...frame(crowded.end), shot: crowded, places: near });
    expect(svg).toContain("data-leader");
  });
});

describe("mapEncodeGraph — mặc định (chưa có EDL) PHẢI ra ĐÚNG chuỗi overlay cũ, không tự thêm filter (review round 2 minor)", () => {
  it("không camera/grade → đúng chuỗi overlay+format trước Task 6, không zoompan/tông màu nào chen vào", () => {
    expect(mapEncodeGraph(undefined, undefined, 100)).toBe("[0:v][1:v]overlay=format=auto:shortest=1,format=yuv420p[v]");
  });
});

/** Dựng ĐÚNG cơ chế `renderMapScene` (nền lặp + ống RGBA thô + `mapEncodeGraph`) với nền/khung tối giản, không
 * cần geo data thật (`loadShapes` tải mạng) — chỉ để kiểm camera/grade không làm ống thô tồn đọng (EPIPE/đứng hình). */
async function encodeSyntheticPipe(camera: Parameters<typeof mapEncodeGraph>[0], grade: Parameters<typeof mapEncodeGraph>[1]): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "map-pipe-"));
  const baseFile = path.join(dir, "base.png");
  await ffmpeg(["-f", "lavfi", "-i", `color=c=black:s=${MAP_W}x${MAP_H}`, "-frames:v", "1", baseFile]);
  const out = path.join(dir, "map.mp4");
  const count = 10;
  const encoder = ffmpegStdin([
    "-loop", "1", "-framerate", String(MAP_FPS), "-i", baseFile,
    "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${MAP_W}x${MAP_H}`, "-framerate", String(MAP_FPS), "-i", "-",
    "-filter_complex", mapEncodeGraph(camera, grade, count),
    "-map", "[v]", "-frames:v", String(count), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out,
  ]);
  for (let i = 0; i < count; i++) {
    // Mỗi khung một màu khác nhau (mô phỏng lớp động mũi tên/nhãn đổi khung mỗi giây hình) — nếu zoompan đứng
    // hình ở khung đầu (lỗi d=frames trên nguồn động), mọi khung ra sẽ giống khung đầu dù input đổi liên tục.
    await encoder.write(Buffer.alloc(MAP_W * MAP_H * 4, Math.min(255, i * 20)));
  }
  await encoder.finish();
  return out;
}

describe("renderMapScene — ống RGBA thô (ffmpeg thật, review round 1 C1: zoompan d=frames làm tồn đọng ống → EPIPE)", () => {
  it("không camera/grade (mặc định) — đọc hết ống, khung cuối khác khung đầu (lớp động vẫn đổi)", async () => {
    const out = await encodeSyntheticPipe(undefined, undefined);
    expect(await duration(out)).toBeGreaterThan(0);
    const first = await ffmpegBytes(["-i", out, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
    const last = await ffmpegBytes(["-i", out, "-ss", "0.36", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
    expect(Buffer.compare(first, last)).not.toBe(0);
  }, 20_000);

  it("CÓ camera push_in (EDL thật) — vẫn đọc hết ống thô (không EPIPE/đứng hình), khung cuối khác khung đầu", async () => {
    const out = await encodeSyntheticPipe({ move: "push_in", zoomFrom: 1.0, zoomTo: 1.12 }, "sepia_warm");
    expect(await duration(out)).toBeGreaterThan(0);
    const first = await ffmpegBytes(["-i", out, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
    const last = await ffmpegBytes(["-i", out, "-ss", "0.36", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"]);
    expect(Buffer.compare(first, last)).not.toBe(0);
  }, 20_000);
});

describe("dựng cảnh bản đồ không để rác", () => {
  it("vẽ nền MỘT lần cho cả cảnh, không dựng lại mỗi khung", () => {
    const base = baseLayersSvg(shapes, (lon: number, lat: number) => [lon, lat] as [number, number]);
    const first = mapFrameSvg({ ...frame(1), base });
    const second = mapFrameSvg({ ...frame(2), base });
    expect(first).toContain(base);
    expect(second).toContain(base);
  });
});

describe("cảnh có hai địa danh sát nhau (video #10094: Sông Hoàng Long – Giản Khẩu)", () => {
  const close = new Map([
    ["Sông Hoàng Long", { lat: 20.2523, lon: 105.9759 }],
    ["Giản Khẩu", { lat: 20.261, lon: 105.98 }],
  ]);
  const closeShot: Shot = { ...shot, route: [...close.keys()], places: [...close.keys()], battles: [], title: undefined, subtitle: undefined };
  // Sông chạy ngang qua khung và ôm bờ biển cách hai địa danh ~1° — chỉ thấy được nếu khung đủ rộng.
  const wide = {
    land: [[[104.5, 19], [107.5, 19], [107.5, 21.5], [104.5, 21.5]]],
    rivers: [[[105, 19.5], [106, 20.3], [107, 21]]],
    coast: [[[107.2, 19], [107.2, 21.5]]],
  };
  const sprite = "data:image/png;base64,AAAA";
  const render = (t: number) => mapFrameSvg({ shot: closeShot, places: close, shapes: wide, t, sprites: { infantry: sprite } });

  /** Điểm (x,y) đầu tiên của các path đất/sông/bờ biển trong nền. */
  const shapePoints = (svg: string) =>
    [...svg.matchAll(/<path d="M([\d.-]+),([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);

  it("khung đủ rộng để đường sông và bờ biển nằm TRONG khung, không chỉ một mảng đất trơn", () => {
    const inside = shapePoints(render(3)).filter(([x, y]) => x >= 0 && x <= 1920 && y >= 0 && y <= 1080);
    // sông + bờ biển (2 path) có điểm đầu trong khung; với khung cũ 0,3° thì chúng nằm ngoài hàng nghìn px
    expect(inside.length).toBeGreaterThanOrEqual(2);
  });

  it("lính giấy vẽ TRƯỚC nhãn địa danh nên không bao giờ che chữ (t296.5: sprite che \"CAO BẰNG\")", () => {
    const svg = render(3.6);
    expect(svg.match(/<image /g)?.length).toBe(3);
    expect(svg.lastIndexOf("<image ")).toBeLessThan(svg.indexOf("<text"));
  });
});
