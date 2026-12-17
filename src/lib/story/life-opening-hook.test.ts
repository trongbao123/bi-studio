import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { openingHookIssues } from "./life-opening-hook";

const HOOK_LEXICON = {
  "life.hook_relation_pattern": { list: ["con dâu", "con trai", "mẹ chồng", "(?<!\\p{L})bà(?!\\p{L})", "(?<!\\p{L})ông(?!\\p{L})", "người thân"] },
  "life.hook_action_pattern": { list: ["giữ hết", "đuổi", "quát", "chiếm", "phản bội", "đòi"] },
  "life.hook_abstract_pattern": { list: ["không phải là[^.!?]{0,120}mà là", "không phải[^.!?]{0,120}mà là"] },
};

beforeEach(() => installPromptPack({ ...buildFixturePack(), ...HOOK_LEXICON }));
afterEach(() => installPromptPack(buildFixturePack()));

const ABSTRACT_HOOK = "Tuổi già sợ nhất không phải là đôi tay hết sức, mà là ngày đôi tay còn làm được mọi thứ, nên người ta cứ mượn mãi không trả. Mời quý vị cùng lắng nghe câu chuyện mang tên Tuổi già, giữ tiền phòng thân. Bà Lành năm nay bảy mươi hai tuổi, dáng nhỏ nhắn.";

describe("LIFE-STORY-NAME luật hook 3 câu đầu (AC hook bằng lời thường)", () => {
  it("câu 1 kiểu 'không phải … mà là …' (triết lý trừu tượng) → lỗi ẩn dụ", () => {
    const issues = openingHookIssues(ABSTRACT_HOOK);
    expect(issues.some((issue) => issue.includes("life.opening_issue_hook_abstract"))).toBe(true);
  });

  it("3 câu đầu không có ai làm gì → lỗi thiếu hành động cụ thể", () => {
    const vague = "Có những điều người ta chỉ hiểu khi đã quá muộn. Thời gian trôi đi lặng lẽ. Mọi thứ rồi cũng đổi thay.";
    const issues = openingHookIssues(vague);
    expect(issues.some((issue) => issue.includes("life.opening_issue_hook_concrete"))).toBe(true);
  });

  it("nói thẳng ai làm gì với ai và mất gì → đạt", () => {
    const concrete = "Bà Lành bảy mươi hai tuổi bán bánh tét suốt tháng chạp. Con dâu giữ hết tiền của bà rồi bảo bà nghỉ ở nhà. Bà chỉ còn lại đôi tay run.";
    expect(openingHookIssues(concrete)).toEqual([]);
  });

  it("kiểu suy ngẫm nêu nỗi sợ cụ thể bằng lời thường, rồi vào việc → đạt", () => {
    const reflection = "Nỗi sợ nhất của người già là bị chính người thân mình phản bội. Mời quý vị cùng lắng nghe câu chuyện mang tên Tuổi già, giữ tiền phòng thân. Con dâu bà Lành giữ hết tiền bán bánh của mẹ chồng.";
    expect(openingHookIssues(reflection)).toEqual([]);
  });

  it("kiểu chào kênh: câu chào không tính vào 3 câu đầu", () => {
    const channel = "Mến chào quý cô bác, anh chị đang lắng nghe trên kênh Chuyện Đời Lắng Đọng. “Má lo mà dọn đồ, mai con cho người tới coi nhà.” Con dâu bà Mận gắt ngay giữa bữa cơm.";
    expect(openingHookIssues(channel)).toEqual([]);
  });

  it("văn bản rỗng → không lỗi (nơi khác bắt thiếu thân)", () => {
    expect(openingHookIssues("")).toEqual([]);
  });
});
