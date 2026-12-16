import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { ffmpeg } from "./ffmpeg";
import { renderLifeCaptionPatch, renderRadioCaptionPatch } from "./radio-compositor";
import { pictureSpanArgs } from "./picture-span";
import { sceneCameraFilter } from "./scene-camera-filter";
import { SceneFraming, SceneMotion } from "@/lib/radio-editor/enums/SceneCamera.enum";

vi.mock("./ffmpeg", () => ({ ffmpeg: vi.fn(), filterPath: (value: string) => value, duration: vi.fn() }));

const LIFE_FPS = 30;
const RADIO_FPS = 24;

async function patchFilter(render: typeof renderLifeCaptionPatch) {
  const dir = await mkdtemp(path.join(tmpdir(), "picture-fps-"));
  try {
    vi.mocked(ffmpeg).mockClear();
    await render({ dir, original: "scene.mp4", start: 0, seconds: 2, cues: [{ start: 0, end: 2, text: "Một" }], out: path.join(dir, "s.mp4") });
    const args = vi.mocked(ffmpeg).mock.calls[0][0];

    return args[args.indexOf("-vf") + 1];
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

it("fps-keep: phụ đề Chuyện đời giữ 30 fps, RADIO giữ 24 fps", async () => {
  expect(await patchFilter(renderLifeCaptionPatch)).toContain(`fps=${LIFE_FPS},`);
  expect(await patchFilter(renderRadioCaptionPatch)).toContain(`fps=${RADIO_FPS},`);
});

it("fps-keep: máy quay do chủ kênh chọn dựng đúng fps nguồn", () => {
  const camera = { framing: SceneFraming.Full, motion: SceneMotion.Push };
  expect(sceneCameraFilter(camera, 8, LIFE_FPS)).toContain(`fps=${LIFE_FPS}`);
  expect(sceneCameraFilter(camera, 8)).toContain(`fps=${RADIO_FPS}`);
});

it("fps-keep: đoạn giữ nguyên cắt theo fps nguồn", () => {
  const args = pictureSpanArgs({ file: "long.mp4", start: 10, end: 20 }, LIFE_FPS, "out.mp4");
  expect(args.join(" ")).toContain(`fps=${LIFE_FPS},`);
  expect(args).toContain("300");
});
