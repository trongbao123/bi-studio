import { describe, expect, it } from "vitest";
import { wizardChannels } from "@/app/series/new/wizard-state";
import { CHANNEL_BRANDS, CHANNEL_SHORT_NAMES } from "@/components/shell/constants/shell.constant";
import { channelProfile, titleMatches } from "@/lib/channel-profile";
import { publishPolicy } from "@/lib/crew/publish-policy";
import { availableVideoTools, canQuickRerender, chapterApprovalMessage, rerenderBlockedReason } from "@/lib/flow/video-tools";
import { assertCommonWriting, hasDedicatedPipeline, isFootballStory, sharedPipelineSeries } from "@/lib/football/football-story";
import { ACTIVE_CHANNELS } from "@/lib/story-flow/channels";
import { DETECTIVE_CHANNEL_KEY, DETECTIVE_GENRE, DETECTIVE_PIPELINE_MESSAGE, isDetectiveStory } from "./detective-story";

const detective = { channel: "trinh-tham", genre: "Trinh thám" };
const life = { channel: "chuyen-doi", genre: "Chuyện đời" };
const reviewVideo = { status: "awaiting_approval" as const, uploadStatus: "none" as const, slimRewriting: false, youtubeVideoId: null, hasExport: true, life: false };

describe("nhận diện kênh trinh thám", () => {
  it("AC-1: nhận theo khoá kênh hoặc thể loại, không lẫn với bóng đá", () => {
    expect(detective).toEqual({ channel: DETECTIVE_CHANNEL_KEY, genre: DETECTIVE_GENRE });
    expect(isDetectiveStory({ channel: "trinh-tham", genre: "Khác" })).toBe(true);
    expect(isDetectiveStory({ channel: "main", genre: "Trinh thám" })).toBe(true);
    expect(isDetectiveStory(life)).toBe(false);
    expect(isDetectiveStory(null)).toBe(false);
    expect(isFootballStory(detective)).toBe(false);
  });
});

describe("kênh trinh thám trên web", () => {
  it("AC-1: có trong danh sách kênh đang chạy, có tên, ký hiệu và hồ sơ riêng", () => {
    expect(ACTIVE_CHANNELS).toContain("trinh-tham");
    expect(CHANNEL_BRANDS["trinh-tham"]?.mark).toBe("TT");
    expect(CHANNEL_SHORT_NAMES["trinh-tham"]).toBe("Trinh Thám");
    expect(channelProfile("trinh-tham").youtubeTitle).toBe("Trinh Thám Nửa Đêm");
    expect(channelProfile("trinh-tham").hashtags).not.toEqual(channelProfile("main").hashtags);
  });

  it("AC-1: nối nhầm kênh Google thì không khớp tên", () => {
    expect(titleMatches("trinh-tham", "Trinh Thám Nửa Đêm")).toBe(true);
    expect(titleMatches("trinh-tham", "Chuyện Đời Lắng Đọng")).toBe(false);
  });

  it("form tạo truyện không mời chọn kênh trinh thám", () => {
    const options = [{ key: "chuyen-doi", name: "Chuyện Đời" }, { key: "trinh-tham", name: "Trinh Thám" }];
    const { channels, initialChannel } = wizardChannels({ options, current: "trinh-tham", fallback: "chuyen-doi" });
    expect(channels.map(({ value }) => value)).toEqual(["chuyen-doi"]);
    expect(initialChannel).toBe("chuyen-doi");
  });
});

describe("vòng chung không đụng video trinh thám", () => {
  it("AC-2: không viết, dựng hay gộp cho kênh trinh thám", () => {
    expect(hasDedicatedPipeline(detective)).toBe(true);
    expect(sharedPipelineSeries([detective, life])).toEqual([life]);
    expect(() => assertCommonWriting(detective)).toThrow(DETECTIVE_PIPELINE_MESSAGE);
    expect(assertCommonWriting(life)).toBe(life);
  });

  it("AC-2: không mời dựng lại hay chấm lại bằng công cụ của kênh khác", () => {
    expect(availableVideoTools({ ...reviewVideo, ...detective })).toEqual([]);
    expect(canQuickRerender({ status: "ready", slimRewriting: false, ...detective }, true)).toBe(false);
    expect(rerenderBlockedReason({ status: "ready", uploadStatus: "none", slimRewriting: false, ...detective })).toBe(DETECTIVE_PIPELINE_MESSAGE);
    expect(chapterApprovalMessage({ approved: true, ...detective })).not.toContain("đang render");
  });

  it("AC-3: luôn chờ chủ kênh duyệt", async () => {
    expect(await publishPolicy("trinh-tham")).toBe("approve");
  });
});
