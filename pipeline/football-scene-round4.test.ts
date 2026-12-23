import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { FootballSceneKind } from "@/lib/football/enums/FootballSceneKind.enum";
import { planFootballScenes } from "@/lib/football/scenes";
import { scriptInput, timingsOf } from "../tests/fixtures/football-scene";
import { parseRenderInput } from "./football-render-input";
import { sceneLayers } from "./football-scene-svg";

const FULL_FFMPEG = "/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg";
if (existsSync(FULL_FFMPEG)) {
  process.env.FFMPEG = FULL_FFMPEG;
}
const { ffmpeg } = await import("./ffmpeg");
const { renderSceneClip } = await import("./football-scene-render");

const SENTENCES = ["Chelsea vừa thông báo.", "Chuyện còn dài.", "Ai cũng chờ.", "Không khí rất vui.", "Mọi người bàn tán."];

function planned(illustrations: { storyId: string; file: string }[]) {
  const segments = [{ kind: "tin", storyIds: ["t1"], text: SENTENCES.join(" ") }];
  const stories = [{ storyIds: ["t1"], headline: "Chelsea có tin mới", outlets: ["BBC"], transfer: "khong-phai" }];
  const input = scriptInput({ segments, stories, illustrations });
  const timings = timingsOf({ seconds: [SENTENCES.length * 4] });
  timings[0].cues = SENTENCES.map((text, at) => ({ start: at * 4, end: (at + 1) * 4, text }));

  return planFootballScenes({ input, timings });
}

describe("hình chính đủ lớn", () => {
  it("mọi cảnh hình: phần hình cao ít nhất nửa vùng hình", () => {
    const short = planned([]).slice(1).filter((scene) => {
      const art = sceneLayers(scene).filter((layer) => layer.box.y >= 200);
      const top = Math.min(...art.map((layer) => layer.box.y));
      const bottom = Math.max(...art.map((layer) => layer.box.y + layer.box.height));

      return bottom - top < 525;
    });

    expect(short.map((scene) => scene.kind)).toEqual([]);
  });
});

describe("đội chưa có màu riêng và lời kết", () => {
  const scenesOf = ({ kind, sentences }: { kind: string; sentences: string[] }) => {
    const segments = [{ kind, storyIds: ["t1"], text: sentences.join(" ") }];
    const stories = [{ storyIds: ["t1"], headline: "Man Utd tìm tiền đạo", outlets: ["BBC"], transfer: "khong-phai" }];
    const timings = timingsOf({ seconds: [sentences.length * 5] });
    timings[0].cues = sentences.map((text, at) => ({ start: at * 5, end: (at + 1) * 5, text }));

    return planFootballScenes({ input: scriptInput({ segments, stories }), timings });
  };

  it("câu nêu đội chưa có màu: áo trung tính ghi đúng tên, không rơi về quả bóng", () => {
    const sentences = ["Man Utd đang hỏi mua.", "Tiền đạo này đang chơi cho Al Ahli."];
    const last = scenesOf({ kind: "tin", sentences }).at(-1);
    const words = last ? sceneLayers(last).flatMap((layer) => layer.texts.map((text) => text.text)) : [];

    expect(last?.art.teams).toEqual(["al-ahli"]);
    expect(words).toContain("Al Ahli");
  });

  it("cảnh lịch trong lời kết có nhãn", () => {
    const scenes = scenesOf({ kind: "ket", sentences: ["Ngày 26 Ipswich tiếp Brentford.", "Hẹn gặp lại."] });

    expect(scenes.filter((scene) => scene.art.teams.length === 2).map((scene) => scene.badge)).toEqual(["LỊCH ĐẤU"]);
  });
});

describe("cảnh tranh", () => {
  it("file JSON chạy tay nhận illustrations", () => {
    const illustrations = [{ storyId: "t1", file: "/tmp/tranh.png" }];

    expect(parseRenderInput(JSON.stringify({ ...scriptInput(), illustrations })).illustrations).toEqual(illustrations);
  });

  it("dựng được từ ảnh tự tạo, có chuyển động và giữ nhãn", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "bong-da-tranh-"));
    const file = path.join(dir, "tranh.png");
    await ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=1280x720", "-frames:v", "1", file]);
    const scene = planned([{ storyId: "t1", file }]).find((item) => item.kind === FootballSceneKind.ILLUSTRATION);
    if (!scene) {
      throw new Error("không có cảnh tranh");
    }

    const words = sceneLayers(scene).flatMap((layer) => layer.texts.map((text) => text.text)).join(" ");
    const clip = await renderSceneClip({ scene: { ...scene, start: 0, end: 2 }, cues: [], dir });
    const frames = [0.2, 1.8].map((second) => path.join(dir, `${second}.png`));
    for (const [at, frame] of frames.entries()) {
      await ffmpeg(["-ss", String([0.2, 1.8][at]), "-i", clip.file, "-frames:v", "1", frame]);
    }
    const difference = await promisify(execFile)(process.env.FFMPEG ?? "ffmpeg", ["-i", frames[0], "-i", frames[1], "-lavfi", "psnr", "-f", "null", "-"]);

    expect(words).toContain("Chelsea có tin mới");
    expect((await stat(clip.file)).size).toBeGreaterThan(20_000);
    expect(difference.stderr).not.toContain("average:inf");
  });
});
