import { describe, expect, it } from "vitest";
import type { QcCriterion, QcIssue } from "@/lib/crew/qc-types";
import { describeStoryFlow, type StoryFlowInput } from "@/lib/story-flow/flow";
import { StoryStage } from "@/lib/story-flow/enums/StoryStage.enum";
import { VideoPhase } from "@/lib/story-flow/enums/VideoPhase.enum";
import { OwnerActionKind } from "./enums/OwnerActionKind.enum";
import { OwnerTone } from "./enums/OwnerTone.enum";
import { QcVerdict } from "./enums/QcVerdict.enum";
import { StepStatus } from "./enums/StepStatus.enum";
import { describeOwnerBox, describeQcRows, describeStageStrip, formatPublishSlot, describeReviewExtras, formatScore, musicAssetNames, qcMarkers, type OwnerBoxInput, type ReviewExtrasInput } from "./video-detail";

const NOW = new Date("2026-12-19T05:00:00Z");
const SLOT_19H = new Date("2026-12-19T12:00:00Z");

/** Điểm mẫu: ảnh khớp thấp, còn lại cao. */
const SCORES: Record<QcCriterion, number | null> = {
  visualMatch: 91.7333, pacing: 96, characterConsistency: null, voice: 97.2, musicSfx: 94, retentionRisk: 95, subtitles: 99, technical: 100,
};

/**
 * Lỗi QC mẫu.
 * @param patch - trường cần đổi
 * @returns lỗi
 */
function issue(patch: Partial<QcIssue>): QcIssue {
  return { at: 100, until: 110, criterion: "visualMatch", severity: "major", note: "Ảnh sai", suggestion: "Vẽ lại", ...patch };
}

/**
 * Luồng của video mẫu.
 * @param video - phần ghi đè của video
 * @returns vòng đời
 */
function flowOf(video: Partial<NonNullable<StoryFlowInput["video"]>>) {
  const base = { id: 10129, status: "held" as const, uploadStatus: "none" as const, error: null, uploadError: null, youtubeVideoId: null, publishAt: SLOT_19H, hasExport: true };
  return describeStoryFlow({ chapterId: 38, chapterStatus: "approved", hasContent: true, video: { ...base, ...video }, isWebWriting: false, now: NOW });
}

/**
 * Đầu vào hộp việc mẫu (video chờ duyệt, duyệt được).
 * @param patch - trường cần đổi
 * @returns đầu vào
 */
function boxInput(patch: Partial<OwnerBoxInput>): OwnerBoxInput {
  return {
    flow: flowOf({ error: "QC: held — điểm 91.7" }), phase: VideoPhase.Review, videoId: 10129, chapterId: 38,
    hasExport: true, canApprove: true, canRerender: true, canRepublish: false, isLoginExpired: false, qcRows: [], editChapterHref: null, now: NOW, ...patch,
  };
}

describe("định dạng", () => {
  it("AC-V5 điểm làm tròn 1 chữ số, dấu phẩy tiếng Việt", () => {
    expect(formatScore(91.7333333)).toBe("91,7");
    expect(formatScore(96)).toBe("96,0");
  });

  it("AC-V1 giờ hẹn cùng ngày chỉ hiện giờ, khác ngày kèm ngày/tháng", () => {
    expect(formatPublishSlot(SLOT_19H, NOW)).toBe("19:00");
    expect(formatPublishSlot(new Date("2026-12-20T12:00:00Z"), NOW)).toBe("19:00 20/12");
  });
});

describe("QC bằng lời", () => {
  it("AC-V2 tiêu chí có ngưỡng: Chưa đạt kèm thiếu bao nhiêu điểm và các mốc lỗi", () => {
    const rows = describeQcRows({ byCriterion: SCORES, passScore: 95, issues: [issue({ at: 723 }), issue({ at: 2460 })] });
    const visual = rows.find((row) => row.criterion === "visualMatch");

    expect(visual?.verdict).toBe(QcVerdict.Fail);
    expect(visual?.scoreText).toBe("91,7");
    expect(visual?.thresholdText).toBe("cần 95");
    expect(visual?.why).toContain("Thiếu 3,3 điểm");
    expect(visual?.why).toContain("12:03");
    expect(visual?.why).toContain("41:00");
  });

  it("AC-V2 điểm bằng ngưỡng là Đạt", () => {
    const rows = describeQcRows({ byCriterion: SCORES, passScore: 95, issues: [] });

    expect(rows.find((row) => row.criterion === "retentionRisk")?.verdict).toBe(QcVerdict.Pass);
    expect(rows.find((row) => row.criterion === "pacing")?.verdict).toBe(QcVerdict.Pass);
  });

  it("AC-V2 tiêu chí không có ngưỡng riêng trong QC thì chỉ hiện điểm, không bịa Đạt", () => {
    const rows = describeQcRows({ byCriterion: SCORES, passScore: 95, issues: [] });
    const voice = rows.find((row) => row.criterion === "voice");

    expect(voice?.verdict).toBe(QcVerdict.Unrated);
    expect(voice?.thresholdText).toBeNull();
    expect(voice?.scoreText).toBe("97,2");
  });

  it("AC-V2 tiêu chí không áp dụng (điểm null) bị bỏ", () => {
    const rows = describeQcRows({ byCriterion: SCORES, passScore: 95, issues: [] });

    expect(rows.some((row) => row.criterion === "characterConsistency")).toBe(false);
  });

  it("AC-V2 chưa có dữ liệu QC thì không có dòng nào", () => {
    expect(describeQcRows({ byCriterion: null, passScore: 95, issues: [] })).toEqual([]);
  });
});

describe("vạch đỏ trên thanh phát", () => {
  it("AC-V2 mỗi lỗi thành một vạch theo tỉ lệ thời lượng, trùng mốc chỉ một vạch", () => {
    const markers = qcMarkers({ issues: [issue({ at: 100 }), issue({ at: 100, criterion: "pacing" }), issue({ at: 500 })], durationSec: 1000 });

    expect(markers.map((marker) => marker.at)).toEqual([100, 500]);
    expect(markers.map((marker) => marker.percent)).toEqual([10, 50]);
  });

  it("AC-V2 không biết thời lượng thì không có vạch", () => {
    expect(qcMarkers({ issues: [issue({ at: 100 })], durationSec: null })).toEqual([]);
  });

  it("AC-V2 mốc vượt thời lượng bị bỏ", () => {
    expect(qcMarkers({ issues: [issue({ at: 2000 })], durationSec: 1000 })).toEqual([]);
  });
});

describe("dải 6 bước", () => {
  it("AC-V1 bước trước dấu tích, bước dừng nổi bật kèm lý do ngắn, bước sau chưa tới", () => {
    const steps = describeStageStrip(flowOf({}));

    expect(steps).toHaveLength(6);
    expect(steps.slice(0, 4).every((step) => step.status === StepStatus.Done)).toBe(true);
    expect(steps[4]).toMatchObject({ stage: StoryStage.ReviewVideo, status: StepStatus.Current, label: "5. Duyệt video — đến lượt bạn" });
    expect(steps[5]).toMatchObject({ status: StepStatus.Upcoming, label: "6. Đăng YouTube" });
  });

  it("AC-V1 video bị lỗi dựng: bước Dựng video là 'bị dừng'", () => {
    const flow = flowOf({ status: "failed", error: "codex (gói) đăng nhập hết hạn" });
    const steps = describeStageStrip(flow);

    expect(steps[3].label).toBe("4. Dựng video — bị dừng");
  });

  it("AC-V1 đã đăng thì cả 6 bước đã xong", () => {
    const steps = describeStageStrip(flowOf({ status: "published", youtubeVideoId: "abc" }));

    expect(steps.every((step) => step.status === StepStatus.Done)).toBe(true);
  });
});

describe("hộp Việc của bạn", () => {
  it("AC-V6 chương bị trả về duyệt truyện thì nút chính là Đọc và duyệt, không có nút duyệt video", () => {
    const flow = describeStoryFlow({ chapterId: 38, chapterStatus: "draft", hasContent: true, isWebWriting: false, now: NOW,
      video: { id: 10129, status: "held", uploadStatus: "none", error: "QC: held", uploadError: null, youtubeVideoId: null, publishAt: null, hasExport: true } });
    const box = describeOwnerBox(boxInput({ flow }));

    expect(box.primary).toMatchObject({ kind: OwnerActionKind.Link, label: "Đọc và duyệt", href: "/chapters/38" });
    expect(box.secondary).toBeNull();
    expect(box.canReturn).toBe(false);
  });

  it("AC-V6 video bị giữ chưa có bản dựng thì nút chính là Sửa chương và dựng lại, không phải nút duyệt bị khoá", () => {
    const box = describeOwnerBox(boxInput({ flow: flowOf({ hasExport: false }), hasExport: false, canApprove: false }));

    expect(box.primary).toMatchObject({ kind: OwnerActionKind.Link, label: "Sửa chương và dựng lại", href: "/chapters/38#edit-held" });
  });

  it("AC-V2 chờ duyệt: nút chính duyệt kèm giờ hẹn, nút phụ dựng lại, có lối trả về", () => {
    const box = describeOwnerBox(boxInput({}));

    expect(box.tone).toBe(OwnerTone.Waiting);
    expect(box.primary).toMatchObject({ kind: OwnerActionKind.Approve, label: "Duyệt và đăng lúc 19:00", lockedReason: null });
    expect(box.secondary).toMatchObject({ kind: OwnerActionKind.Rerender, label: "Dựng lại video", lockedReason: null });
    expect(box.canReturn).toBe(true);
  });

  it("AC-V2 chưa hẹn giờ thì nút là Duyệt và đăng", () => {
    const box = describeOwnerBox(boxInput({ flow: flowOf({ publishAt: null, error: null }) }));

    expect(box.primary?.label).toBe("Duyệt và đăng");
  });

  it("AC-V2 QC giữ lại vì tiêu chí chưa đạt thì lời giải thích nêu tiêu chí đó", () => {
    const qcRows = describeQcRows({ byCriterion: SCORES, passScore: 95, issues: [] });
    const box = describeOwnerBox(boxInput({ qcRows }));

    expect(box.body).toContain("ảnh khớp với lời kể");
    expect(box.body).toContain("91,7");
  });

  it("AC-V3 lỗi đăng nhập: nút chính đăng nhập lại, nút phụ khoá có lý do", () => {
    const flow = flowOf({ status: "failed", error: "codex (gói) đăng nhập hết hạn" });
    const box = describeOwnerBox(boxInput({ flow, phase: VideoPhase.Failed, canApprove: false, isLoginExpired: true }));

    expect(box.tone).toBe(OwnerTone.Blocked);
    expect(box.heading).toBe("Cần đăng nhập lại Codex");
    expect(box.primary).toMatchObject({ kind: OwnerActionKind.Link, label: "Đăng nhập lại Codex", href: "/settings/ai" });
    expect(box.secondary?.kind).toBe(OwnerActionKind.Rerender);
    expect(box.secondary?.lockedReason).toBeTruthy();
    expect(box.canReturn).toBe(false);
  });

  it("AC-V3 lỗi khác: nút chính Xem lỗi trỏ sang tab Nâng cao, dựng lại mở được", () => {
    const flow = flowOf({ status: "failed", error: "ffmpeg lỗi" });
    const box = describeOwnerBox(boxInput({ flow, phase: VideoPhase.Failed, canApprove: false }));

    expect(box.primary).toMatchObject({ kind: OwnerActionKind.Link, label: "Xem lỗi", href: "/videos/10129?tab=advanced" });
    expect(box.secondary).toMatchObject({ kind: OwnerActionKind.Rerender, lockedReason: null });
  });

  it("AC-V5 đã đăng: nút Mở trên YouTube, không có nút phụ, không nút khoá", () => {
    const flow = flowOf({ status: "published", youtubeVideoId: "abc123" });
    const box = describeOwnerBox(boxInput({ flow, phase: VideoPhase.Published, canApprove: false, canRerender: false }));

    expect(box.tone).toBe(OwnerTone.Done);
    expect(box.primary).toMatchObject({ kind: OwnerActionKind.Link, label: "Mở trên YouTube", href: "https://www.youtube.com/watch?v=abc123" });
    expect(box.secondary).toBeNull();
    expect(box.canReturn).toBe(false);
  });

  it("AC-V5 chờ duyệt nhưng chưa có bản xuất: nút duyệt khoá kèm lý do", () => {
    const box = describeOwnerBox(boxInput({ hasExport: false, canApprove: false }));

    expect(box.primary?.kind).toBe(OwnerActionKind.Approve);
    expect(box.primary?.lockedReason).toBeTruthy();
  });

  it("AC-V3 máy đang dựng: không có nút nào", () => {
    const flow = flowOf({ status: "rendering" });
    const box = describeOwnerBox(boxInput({ flow, phase: VideoPhase.Rendering, canApprove: false, canRerender: false }));

    expect(box.tone).toBe(OwnerTone.Machine);
    expect(box.primary).toBeNull();
    expect(box.secondary).toBeNull();
  });

  it("AC-V3 đăng YouTube lỗi: nút phụ đăng lại khi đăng lại được", () => {
    const flow = flowOf({ status: "ready", uploadStatus: "failed", uploadError: "upload youtube lỗi" });
    const box = describeOwnerBox(boxInput({ flow, phase: VideoPhase.Scheduled, canApprove: false, canRerender: false, canRepublish: true }));

    expect(box.secondary).toMatchObject({ kind: OwnerActionKind.Republish, label: "Đăng lại lên YouTube" });
  });
});

describe("hộp Việc của bạn — đã đăng", () => {
  it("AC-V5 đã đăng: nội dung nói giờ đăng thay vì lặp tiêu đề", () => {
    const flow = flowOf({ status: "published", youtubeVideoId: "abc123" });
    const box = describeOwnerBox(boxInput({ flow, phase: VideoPhase.Published, canApprove: false, canRerender: false }));

    expect(box.body).toBe("Đăng lúc 19:00.");
  });
});

describe("hộp Việc của bạn — chương bị giữ vì nội dung", () => {
  it("AC-V2 chưa có bản dựng và chương cần sửa: nút phụ mở trang sửa chương, lời nói rõ chưa có bản dựng", () => {
    const box = describeOwnerBox(boxInput({ hasExport: false, canApprove: false, canRerender: false, editChapterHref: "/chapters/38#edit-held" }));

    expect(box.secondary).toMatchObject({ kind: OwnerActionKind.Link, label: "Sửa chương và dựng lại", href: "/chapters/38#edit-held" });
    expect(box.body).toBe("Chưa có bản dựng để xem. Sửa chương rồi dựng lại.");
  });
});

describe("hộp Việc của bạn — chưa có video để xem", () => {
  it("AC-1 chương trả về duyệt truyện: tiêu đề nói đọc truyện, không nói xem xong", () => {
    const flow = describeStoryFlow({ chapterId: 38, chapterStatus: "draft", hasContent: true, isWebWriting: false, now: NOW,
      video: { id: 10129, status: "held", uploadStatus: "none", error: "QC: held", uploadError: null, youtubeVideoId: null, publishAt: null, hasExport: true } });
    const box = describeOwnerBox(boxInput({ flow }));

    expect(box.heading).toBe("Đọc truyện rồi duyệt");
  });

  it("AC-1 video giữ chưa dựng, chương cần sửa: tiêu đề nói sửa chương", () => {
    const box = describeOwnerBox(boxInput({ flow: flowOf({ hasExport: false }), hasExport: false, canApprove: false, canRerender: false, editChapterHref: "/chapters/38#edit-held" }));

    expect(box.heading).toBe("Sửa chương rồi dựng lại");
  });

  it("AC-7 video chờ extension vẽ ảnh: tiêu đề nói chờ vẽ ảnh, không bảo sửa chương", () => {
    const flow = flowOf({ status: "queued", hasExport: false, webArt: { done: 1, total: 3 } });
    const box = describeOwnerBox(boxInput({ flow, phase: VideoPhase.Rendering, hasExport: false, canApprove: false, canRerender: false }));

    expect(box.heading).toBe("Chờ vẽ ảnh trên trình duyệt");
    expect(box.body).not.toContain("Chờ vẽ ảnh trên trình duyệt");
  });

  it("AC-7 chờ vẽ ảnh ở trang chi tiết: không có nút chính trỏ về chính trang đang xem", () => {
    const flow = flowOf({ status: "queued", hasExport: false, webArt: { done: 1, total: 3 } });
    const box = describeOwnerBox(boxInput({ flow, phase: VideoPhase.Rendering, hasExport: false, canApprove: false, canRerender: false }));

    expect(box.primary).toBeNull();
  });

  it("AC-2 video giữ chưa dựng, chương sửa được: không có nút phụ Dựng lại bị khoá", () => {
    const box = describeOwnerBox(boxInput({ flow: flowOf({ hasExport: false }), hasExport: false, canApprove: false, canRerender: false, editChapterHref: "/chapters/38#edit-held" }));

    expect(box.primary).toMatchObject({ kind: OwnerActionKind.Link, label: "Sửa chương và dựng lại" });
    expect(box.secondary).toBeNull();
  });

  it("AC-3 video chờ duyệt có bản xuất vẫn giữ tiêu đề Xem xong thì quyết định và nút phụ Dựng lại", () => {
    const box = describeOwnerBox(boxInput({}));

    expect(box.heading).toBe("Xem xong thì quyết định");
    expect(box.secondary).toMatchObject({ kind: OwnerActionKind.Rerender, lockedReason: null });
  });

  it("AC-1 máy đang dựng (bước Dựng video, không chờ chủ kênh): tiêu đề vẫn là Máy đang làm", () => {
    const box = describeOwnerBox(boxInput({ flow: flowOf({ status: "rendering" }), phase: VideoPhase.Rendering, canApprove: false, canRerender: false }));

    expect(box.heading).toBe("Máy đang làm");
  });

  it("AC-3 bước dựng mà dựng lại được (không có chương cần sửa): vẫn có nút phụ Dựng lại", () => {
    const box = describeOwnerBox(boxInput({ flow: flowOf({ hasExport: false }), hasExport: false, canApprove: false, canRerender: true }));

    expect(box.secondary).toMatchObject({ kind: OwnerActionKind.Rerender, lockedReason: null });
  });
});

describe("hộp Việc của bạn — giờ hẹn đã qua", () => {
  it("AC-V2 giờ hẹn đã qua thì nút là Duyệt và đăng ngay, không ghi giờ đã trôi", () => {
    const pastSlot = new Date("2026-12-17T12:00:00Z");
    const box = describeOwnerBox(boxInput({ flow: flowOf({ publishAt: pastSlot }) }));

    expect(box.primary?.label).toBe("Duyệt và đăng ngay");
  });
});

describe("describeReviewExtras", () => {
  const base: ReviewExtrasInput = {
    status: "held", isCompilation: false, slimRewriting: false, elderOpeningWarning: null, editableChapter: false,
    scriptIssues: [], canApprove: true, tools: ["requc", "rerender", "retitle"],
  };

  it("AC-V2 video chờ duyệt bình thường: góp ý, lý do giữ và công cụ duyệt đều hiện", () => {
    expect(describeReviewExtras(base)).toEqual({
      rewriteNotice: false, elderWarning: null, showHold: true, showFeedback: true, showTools: true, scriptIssuesText: null,
    });
  });

  it("AC-V2 có nhận xét biên tập mở đầu thì hiện cảnh báo khi video đang chờ duyệt", () => {
    expect(describeReviewExtras({ ...base, elderOpeningWarning: "Mở đầu dài" }).elderWarning).toBe("Mở đầu dài");
    expect(describeReviewExtras({ ...base, status: "ready", elderOpeningWarning: "Mở đầu dài" }).elderWarning).toBeNull();
  });

  it("AC-V2 đang chờ viết lại thì hiện thông báo giữ để viết lại", () => {
    expect(describeReviewExtras({ ...base, slimRewriting: true }).rewriteNotice).toBe(true);
  });

  it("AC-V2 chương bị giữ vì nội dung: hiện lý do kịch bản, ẩn góp ý và công cụ", () => {
    const extras = describeReviewExtras({ ...base, editableChapter: true, scriptIssues: ["Thiếu mở đầu.", "Sai tên."] });

    expect(extras.scriptIssuesText).toBe("Thiếu mở đầu. Sai tên.");
    expect(extras.showFeedback).toBe(false);
    expect(extras.showTools).toBe(false);
  });

  it("AC-V2 bản gộp không có ô góp ý viết lại; không có công cụ nào thì không có thẻ công cụ", () => {
    expect(describeReviewExtras({ ...base, isCompilation: true }).showFeedback).toBe(false);
    expect(describeReviewExtras({ ...base, tools: ["rerender"] }).showTools).toBe(false);
  });
});

describe("musicAssetNames", () => {
  it("AC-12 lấy tên bản nhạc theo thứ tự ghi công, bỏ trùng", () => {
    const sources = [{ asset: "a.mp3" }, { asset: "b.mp3" }, { asset: "a.mp3" }];

    expect(musicAssetNames(sources)).toEqual(["a.mp3", "b.mp3"]);
  });

  it("AC-12 chưa ghi công hoặc meta hỏng -> rỗng", () => {
    expect(musicAssetNames(null)).toEqual([]);
    expect(musicAssetNames(undefined)).toEqual([]);
    expect(musicAssetNames("lạ")).toEqual([]);
    expect(musicAssetNames([{ asset: 5 }, null, { asset: "ok.mp3" }])).toEqual(["ok.mp3"]);
  });
});
