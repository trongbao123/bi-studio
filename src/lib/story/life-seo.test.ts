import { describe, expect, it } from "vitest";
import { LIFE_GENRE_TAGS, LIFE_HASHTAG_COUNT } from "./constants/life-seo.constant";
import { lifeHashtagOf, isSearchableStoryTag, lifeChannelIntro, lifeHashtags, lifeSummaryHookProblem } from "./life-seo";

/** Thẻ rác của video #10100: chi tiết vật dụng, con số và tên món. */
const JUNK_TAGS_10100 = ["lạt tre xương cá", "chái bếp bỏ trống", "170 đơn cận Tết", "Bánh Tét Nhà Má"];
/** Cụm tìm kiếm theo chủ đề mà đối thủ dùng. */
const SEARCHABLE_TAGS = ["mẹ chồng nàng dâu", "con dâu bất hiếu", "mẹ già bị con đuổi", "chồng bỏ vợ nghèo"];

describe("SEO-RIVAL AC-3 hashtag không dấu suy ra từ thẻ thể loại", () => {
  it.each([
    ["truyện tuổi già", "#truyentuoigia"],
    ["Đọc truyện ngủ ngon", "#doctruyenngungon"],
    ["kể chuyện đêm khuya", "#kechuyendemkhuya"],
  ])("%s -> %s", (phrase, expected) => {
    expect(lifeHashtagOf(phrase)).toBe(expected);
  });

  it("chọn 5–8 hashtag chữ thường liền nhau, không trùng, lấy theo thứ tự ưu tiên của bộ thẻ", () => {
    const hashtags = lifeHashtags(LIFE_GENRE_TAGS);
    expect(hashtags).toHaveLength(LIFE_HASHTAG_COUNT);
    expect(LIFE_HASHTAG_COUNT).toBeGreaterThanOrEqual(5);
    expect(LIFE_HASHTAG_COUNT).toBeLessThanOrEqual(8);
    expect(new Set(hashtags).size).toBe(hashtags.length);
    for (const hashtag of hashtags) {
      expect(hashtag).toMatch(/^#[a-z0-9]+$/);
    }
    expect(hashtags).toContain("#truyentuoigia");
  });

  it("bỏ thẻ không ra được hashtag", () => {
    expect(lifeHashtags(["???", "chuyện gia đình"])).toEqual(["#chuyengiadinh"]);
  });
});

describe("SEO-RIVAL AC-2 đoạn giới thiệu kênh chứa mọi cụm thể loại", () => {
  it("nêu tên kênh và từng cụm thẻ thể loại nguyên văn", () => {
    const intro = lifeChannelIntro({ channelName: "Chuyện Đời Lắng Đọng", genreTags: LIFE_GENRE_TAGS });
    expect(intro).toContain("Chuyện Đời Lắng Đọng");
    for (const tag of LIFE_GENRE_TAGS) {
      expect(intro).toContain(tag);
    }
  });
});

describe("SEO-RIVAL AC-4 luật loại thẻ rác đặc thù của truyện", () => {
  it.each(JUNK_TAGS_10100)("loại thẻ rác %s", tag => {
    expect(isSearchableStoryTag(tag)).toBe(false);
  });

  it.each(SEARCHABLE_TAGS)("giữ cụm tìm kiếm %s", tag => {
    expect(isSearchableStoryTag(tag)).toBe(true);
  });

  it.each(["mẹ", "mẹ chồng nàng dâu bất hiếu bị con đuổi", "con dâu bất hiếu 2026", "bà Tư bất hiếu"])("loại thẻ sai độ dài, có số hoặc tên riêng: %s", tag => {
    expect(isSearchableStoryTag(tag)).toBe(false);
  });
});

describe("SEO-RIVAL AC-1 lời dẫn kết bằng câu hỏi bỏ lửng", () => {
  it("nhận lời dẫn có câu cuối là câu hỏi", () => {
    expect(lifeSummaryHookProblem("Bà Hai bị đuổi khỏi bếp. Liệu con dâu còn đường về?")).toBeUndefined();
  });

  it("đòi viết lại khi câu cuối không phải câu hỏi", () => {
    expect(lifeSummaryHookProblem("Bà Hai bị đuổi khỏi bếp. Con dâu bỏ đi.")).toEqual(expect.stringContaining("câu hỏi"));
  });

  it.each(["Liệu con dâu còn đường về?..", "Liệu con dâu còn đường về?!", "Liệu con dâu còn đường về?\u2026"])("nhận lời dẫn kết bằng dấu hỏi kèm dấu chấm hoặc than: %s", ending => {
    expect(lifeSummaryHookProblem(`Bà Hai bị đuổi khỏi bếp. ${ending}`)).toBeUndefined();
  });
});
