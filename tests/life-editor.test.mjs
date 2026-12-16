import assert from "node:assert/strict";
import test from "node:test";
import { lifeSceneWindows } from "../src/lib/radio-editor/life-scene-windows.ts";

const scenes = [{ i: 0, start: 0, end: 20, file: "long-img-0.jpg", text: "Xem trước" }];
const source = { assetId: 11, bodyOffset: 0, seconds: 3, shots: [{ id: "s0000", start: 0, end: 3 }] };

test("EDL đúng asset cung cấp mốc dựng dù tiến độ đã đổi", () => {
  const result = lifeSceneWindows({ assetId: 11, source, scenes });
  assert.equal(result.confirmed, true);
  assert.equal(result.windows[0].end, 3);
});

test("EDL cũ chỉ cho xem theo tiến độ", () => {
  const result = lifeSceneWindows({ assetId: 12, source, scenes });
  assert.equal(result.confirmed, false);
  assert.equal(result.windows[0].end, 20);
});
