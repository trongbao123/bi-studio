import { describe, expect, it } from "vitest";
import { StageState } from "@/lib/story-flow/enums/StageState.enum";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { FlowStepState } from "./enums/FlowStepState.enum";
import { flowStepsOf } from "./flow-steps";

const labels = (steps: ReturnType<typeof flowStepsOf>) => steps.map((step) => step.label);
const states = (steps: ReturnType<typeof flowStepsOf>) => steps.map((step) => step.state);
const { Done, Current, Failed, Todo } = FlowStepState;

describe("flowStepsOf — map bước chương sang dải 8 bước", () => {
  it("AC-7: thứ tự tám bước Dàn ý → Viết → Doctor → Duyệt → Giọng → Ảnh → Dựng → Đăng", () => {
    const steps = flowStepsOf({ stage: StoryStage.Outline, state: StageState.Todo, waitingForWebArt: false });

    expect(labels(steps)).toEqual(["Dàn ý", "Viết", "Doctor", "Duyệt", "Giọng", "Ảnh", "Dựng", "Đăng"]);
  });

  it("AC-7: đang viết → Viết là bước hiện tại, Dàn ý xong", () => {
    const steps = flowStepsOf({ stage: StoryStage.Write, state: StageState.Running, waitingForWebArt: false });

    expect(states(steps)).toEqual([Done, Current, Todo, Todo, Todo, Todo, Todo, Todo]);
  });

  it("AC-7: duyệt truyện → Duyệt hiện tại, ba bước trước xong", () => {
    const steps = flowStepsOf({ stage: StoryStage.ReviewStory, state: StageState.Waiting, waitingForWebArt: false });

    expect(states(steps)).toEqual([Done, Done, Done, Current, Todo, Todo, Todo, Todo]);
  });

  it("AC-7: đang dựng → Dựng hiện tại; chờ vẽ ảnh web → Ảnh hiện tại", () => {
    const rendering = flowStepsOf({ stage: StoryStage.Render, state: StageState.Running, waitingForWebArt: false });
    const waitingArt = flowStepsOf({ stage: StoryStage.Render, state: StageState.Waiting, waitingForWebArt: true });

    expect(states(rendering)).toEqual([Done, Done, Done, Done, Done, Done, Current, Todo]);
    expect(states(waitingArt)).toEqual([Done, Done, Done, Done, Done, Current, Todo, Todo]);
  });

  it("AC-7: bước bị dừng (Blocked) tô lỗi thay vì hiện tại", () => {
    const steps = flowStepsOf({ stage: StoryStage.Render, state: StageState.Blocked, waitingForWebArt: false });

    expect(states(steps)[6]).toBe(Failed);
  });

  it("AC-7: duyệt video → Duyệt hiện tại, phần dựng đã xong, Đăng chưa", () => {
    const steps = flowStepsOf({ stage: StoryStage.ReviewVideo, state: StageState.Waiting, waitingForWebArt: false });

    expect(states(steps)).toEqual([Done, Done, Done, Current, Done, Done, Done, Todo]);
  });

  it("AC-7: đã đăng → tất cả xong; đăng lỗi → Đăng tô lỗi", () => {
    const published = flowStepsOf({ stage: StoryStage.Publish, state: StageState.Done, waitingForWebArt: false });
    const failed = flowStepsOf({ stage: StoryStage.Publish, state: StageState.Blocked, waitingForWebArt: false });

    expect(states(published).every((state) => state === Done)).toBe(true);
    expect(states(failed)[7]).toBe(Failed);
  });
});
