import { describe, expect, it } from "vitest";
import { scriptInput } from "../tests/fixtures/football-scene";
import { parseRenderInput } from "./football-render-input";

describe("đầu vào CLI dựng bản tin", () => {
  it("giữ mảng, tòa án, chưa xác nhận và độ nhạy cảm của tin", () => {
    const stories = [{ storyIds: ["t1"], headline: "Tin", outlets: ["BBC"], transfer: "khong-phai", region: "viet-nam", court: true, unconfirmed: true, sensitivity: "rat-nhay-cam" }];
    const raw = JSON.stringify(scriptInput({ stories }));

    expect(parseRenderInput(raw).stories).toEqual(stories);
  });
});
