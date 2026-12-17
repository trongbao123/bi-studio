import { describe, expect, it } from "vitest";
import { RivalCommentReaction } from "./enums/RivalCommentReaction.enum";
import { analyzeRivalComments, buildRivalCommentsDoc, parseRivalComments, topRivalComments } from "./life-rival-comments";

describe("LIFE-EMOTION đọc bình luận từ yt-dlp", () => {
  it("AC-6 lấy chữ và lượt thích; bỏ bình luận rỗng; thiếu lượt thích là 0", () => {
    const stdout = '[{"text":"Bực quá","like_count":5},{"text":"   ","like_count":1},{"text":"Xót xa","like_count":null}]';

    expect(parseRivalComments(stdout)).toEqual([{ text: "Bực quá", likes: 5 }, { text: "Xót xa", likes: 0 }]);
  });

  it("AC-6 không có bình luận (NA, rỗng, sai JSON, không phải mảng) → mảng rỗng, không ném lỗi", () => {
    expect(parseRivalComments("NA")).toEqual([]);
    expect(parseRivalComments("")).toEqual([]);
    expect(parseRivalComments("{bad")).toEqual([]);
    expect(parseRivalComments('{"text":"x"}')).toEqual([]);
  });
});

describe("LIFE-EMOTION thống kê bình luận", () => {
  const comments = [
    { text: "Thật bực mình với người vợ, quá phẫn nộ", likes: 9 },
    { text: "Xót xa cho bà quá", likes: 7 },
    { text: "Mong kẻ bạc tình nhận bài học, quả báo đến sớm", likes: 5 },
    { text: "Kẻ bạc tình này đáng đời", likes: 3 },
    { text: "Hay quá cảm ơn kênh", likes: 1 },
    { text: "Chắc chắn kẻ bạc tình sẽ hối hận", likes: 0 },
  ];

  it("AC-6 đếm số bình luận có từng loại phản ứng (một bình luận có thể thuộc nhiều loại)", () => {
    const stats = analyzeRivalComments(comments);

    expect(stats.total).toBe(6);
    expect(stats.reactions[RivalCommentReaction.OUTRAGE]).toBe(1);
    expect(stats.reactions[RivalCommentReaction.PITY]).toBe(1);
    expect(stats.reactions[RivalCommentReaction.KARMA]).toBe(2);
    expect(stats.reactions[RivalCommentReaction.LESSON]).toBe(2);
  });

  it("AC-6 cụm 3 từ lặp ở ít nhất 3 bình luận khác nhau được nêu kèm số lần; cụm lặp ít hơn thì bỏ", () => {
    const stats = analyzeRivalComments(comments);

    expect(stats.phrases).toContainEqual({ phrase: "kẻ bạc tình", count: 3 });
    expect(stats.phrases.some(item => item.phrase === "hay quá cảm")).toBe(false);
  });

  it("AC-6 không có bình luận → số 0, không chia cho 0", () => {
    expect(analyzeRivalComments([])).toEqual({ total: 0, reactions: { OUTRAGE: 0, PITY: 0, KARMA: 0, LESSON: 0 }, phrases: [] });
  });

  it("AC-7 bình luận nhiều lượt thích nhất toàn lượt gom, kèm video nguồn, cắt theo giới hạn", () => {
    const top = topRivalComments([{ videoId: "a", comments: comments.slice(0, 2) }, { videoId: "b", comments: [{ text: "Ý kiến hay", likes: 8 }] }], 2);

    expect(top).toEqual([{ videoId: "a", text: "Thật bực mình với người vợ, quá phẫn nộ", likes: 9 }, { videoId: "b", text: "Ý kiến hay", likes: 8 }]);
  });

  it("AC-7 bản tổng hợp gộp thống kê mọi video, đếm video có bình luận, gắn tiêu đề cho bình luận nổi bật", () => {
    const doc = buildRivalCommentsDoc([
      { videoId: "a", title: "Truyện A", comments: comments.slice(0, 2) },
      { videoId: "b", title: "Truyện B", comments: [] },
    ], "2026-12-17T00:00:00.000Z");

    expect(doc.total).toBe(2);
    expect(doc.videoCount).toBe(1);
    expect(doc.top[0]).toEqual({ videoId: "a", title: "Truyện A", text: "Thật bực mình với người vợ, quá phẫn nộ", likes: 9 });
  });
});
