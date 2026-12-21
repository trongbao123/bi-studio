import { describe, expect, it } from "vitest";
import { cleanTags } from "@/lib/youtube-tags";
import { AI_NOTE } from "@/lib/seo-optimize";
import { LIFE_GENRE_TAGS } from "./constants/life-seo.constant";
import { appendLifeTimestampLines, composeLifePublication, lifePublicationProblems } from "./life-publication-meta";

const title = "10 năm sau, con trai đóng sầm cổng hỏi tôi: “Ông là ai?”";
const channel = { name: "Chuyện Đời Lắng Đọng", url: "https://www.youtube.com/@ChuyenDoi" };
const genreTags = LIFE_GENRE_TAGS;
const story = "10 năm sau, con trai đóng sầm cổng. Ông là ai? Người chồng trắng tay trở về làng, gặp lại vợ cũ và mẹ chồng.";
const draft = {
  title,
  description: "Người chồng trắng tay trở về làng. Con trai đóng sầm cổng khi thấy cha. Người vợ cũ đứng nhìn.",
  tags: ["chồng trắng tay", "vợ cũ", "người chồng bội bạc"],
};
const marks = [{ start: 0, title: "Người cha về làng" }, { start: 65, title: "Đứa con đóng cổng" }, { start: 190, title: "Người vợ cũ đứng nhìn" }];
const request = { draft, story, channel, genreTags, timestamps: marks };

describe("metadata công khai của truyện đời", () => {
  it("yêu cầu viết lại câu radio dồn cả hoàn cảnh và điều kiện vào một hơi", () => {
    const description = "Các cô bác ạ, về làng sau 10 năm chỉ còn chiếc ba lô và hai bộ quần áo, người con trai được mẹ hứa để lại căn nhà ba gian nếu đưa được mẹ con vợ cũ về đây.";
    expect(lifePublicationProblems({ ...request, draft: { ...draft, description } })).toContainEqual(expect.stringContaining("câu ngắn"));
  });

  it("ghép tiêu đề, mốc thật, công bố AI, miễn trừ và đăng ký đúng kênh", () => {
    const meta = composeLifePublication(request);
    expect(meta.description.split("\n")[0]).toBe(title);
    expect(meta.description).toContain("1:05 Đứa con đóng cổng");
    expect(meta.description).toMatch(/AI/);
    expect(meta.description).toMatch(/phóng tác/iu);
    expect(meta.description).toContain(channel.url + "?sub_confirmation=1");
    expect(meta.tags).toEqual([channel.name, ...draft.tags, ...genreTags]);
    expect(cleanTags(meta.tags, true, channel.name)).toEqual(meta.tags);
    expect(lifePublicationProblems(request)).toEqual([]);
  });

  it.each(["10 năm sau: Cái kết đắng!", "Bỏ vợ nghèo đi theo người giàu, 10 năm sau trắng tay trở về: Cái kết đắng cho kẻ bội bạc!", "97 năm sau, con trai đóng sầm cổng", "Người cha quay về", "Tôi gặp lại cha " + "a".repeat(100)])("loại tiêu đề %s", (invalidTitle) => {
    expect(lifePublicationProblems({ ...request, draft: { ...draft, title: invalidTitle } })).not.toHaveLength(0);
  });

  it("giữ tên kênh nhiều hơn sáu từ qua cả bước làm sạch tag YouTube", () => {
    const name = "Truyện Đêm Khuya Cùng Cô Sáu Radio";
    const result = composeLifePublication({ ...request, channel: { ...channel, name } });
    expect(cleanTags(result.tags, true, name)[0]).toBe(name);
  });

  it("nhận Chương là tên người, chương trình và học tập kèm số", () => {
    const description = "Ông Chương mở chương trình tivi. Con trai ông học tập 3 năm ở Nhật.";
    expect(lifePublicationProblems({ ...request, draft: { ...draft, description } })).toEqual([]);
  });

  it.each(["Ông Chương 70 tuổi bị con đuổi", "Ông Chương sau 10 năm trở về", "Ông Chương đầu bạc trở về", "giải bài tập 3", "học  tập 3 năm"])("giữ cụm từ thuộc lời kể: %s", description => {
    const storyWithName = [story, description].join(" ");
    expect(lifePublicationProblems({ ...request, story: storyWithName, draft: { ...draft, description } })).toEqual([]);
    if (/\d/.test(description)) {
      expect(lifePublicationProblems({ ...request, story: storyWithName, draft: { ...draft, title: description } })).toEqual([]);
    }
  });

  it("giữ tên Chương nhưng vẫn loại dấu vết ở phần sau cùng câu", () => {
    const description = "Ông Chương 70 tuổi mở cửa, chương 8.";
    expect(lifePublicationProblems({ ...request, draft: { ...draft, description } })).not.toHaveLength(0);
  });

  it("đối chiếu cả tiêu đề lẫn nguồn nhập từ bàn phím Unicode tổ hợp", () => {
    expect(lifePublicationProblems({ ...request, story: story.normalize("NFD") })).toEqual([]);
    const vague = '“Ông là ai?” – Cái kết đắng'.normalize("NFD");
    expect(lifePublicationProblems({ ...request, draft: { ...draft, title: vague } })).not.toHaveLength(0);
  });

  it("tên kênh có dấu phẩy giữ được tag kênh sau khi làm sạch", () => {
    const name = "Đời, Kể Chuyện";
    const publication = { ...request, channel: { ...channel, name } };
    expect(lifePublicationProblems(publication)).toEqual([]);
    expect(composeLifePublication(publication).tags[0]).toBe("Đời Kể Chuyện");
  });

  it("bộ tag cũ nhiều hơn 10 phần tử vẫn dùng bộ cố định cũ", () => {
    const old = Array.from({ length: 12 }, (_, index) => `truyện gia đình ${index}`);
    const tags = cleanTags(old, true);
    expect(tags[0]).toBe("audio truyện");
    expect(tags.at(-1)).toBe(old.at(-1));
    expect(tags.length).toBeGreaterThan(15);
  });

  it("kiểm cả đơn vị và giá trị thập phân của con số", () => {
    const source = story + " Ông vay 2,5 tỷ để mua đất.";
    for (const amount of ["10 tỷ", "5,2 tỷ"]) {
      expect(lifePublicationProblems({ ...request, story: source, draft: { ...draft, title: amount + " mua đất, con trai đóng sầm cổng" } })).not.toHaveLength(0);
    }
  });

  it("giữ cú lật có chi tiết đúng trong truyện sau cụm bất ngờ", () => {
    const concrete = "10 năm sau tôi về làng, bất ngờ con trai đóng sầm cổng";
    expect(lifePublicationProblems({ ...request, draft: { ...draft, title: concrete } })).toEqual([]);
  });

  it.each(["chương 8", "Tập 2", "chapter_id=21", "youtube_video_id=abc", "chương 8".normalize("NFD"), "scene-prompts", "v1".repeat(5) + "X"])("không lộ dữ liệu nội bộ %s", (internal) => {
    expect(lifePublicationProblems({ ...request, draft: { ...draft, description: internal } })).not.toHaveLength(0);
  });

  it("không tính các tag khán giả hoặc chi tiết ngoài truyện vào tag riêng", () => {
    expect(lifePublicationProblems({ ...request, draft: { ...draft, tags: [...genreTags, "ca ghép gan", "dãy nhà trọ", "trưởng khoa"] } })).not.toHaveLength(0);
  });
});

// LIFE-META-FROM-RIVALS AC6: one source detail remains readable on mobile.
it("AC6 rejects an 81 character public title", () => {
  const longTitle = "10 năm sau " + "a".repeat(70);
  expect(longTitle).toHaveLength(81);
  expect(lifePublicationProblems({ ...request, draft: { ...draft, title: longTitle } })).not.toHaveLength(0);
});

it.each([[
  "mười năm sau, con trai đóng sầm cổng", "10 năm sau, con trai đóng sầm cổng",
], ["hai mươi bảy năm sau, con trai đóng sầm cổng", "27 năm sau, con trai đóng sầm cổng"], [
  "chín mươi chín tuổi, con trai đóng sầm cổng", "99 tuổi, con trai đóng sầm cổng",
]])("AC6 canonical quantity %s", (source, canonicalTitle) => {
  expect(lifePublicationProblems({ ...request, story: source + ". " + story, draft: { ...draft, title: canonicalTitle } })).toEqual([]);
});

it.each(["97 năm sau, con trai đóng sầm cổng", "10 tỷ, con trai đóng sầm cổng"])("AC5 rejects mismatched spoken quantity %s", unsupported => {
  expect(lifePublicationProblems({ ...request, story: "Mười năm sau, con trai đóng sầm cổng. " + story, draft: { ...draft, title: unsupported } })).not.toHaveLength(0);
});

it("AC5 does not extract 27 years from a larger spoken quantity", () => {
  const source = "Một trăm hai mươi bảy năm sau, con trai đóng sầm cổng. Người chồng trắng tay gặp lại vợ cũ.";
  expect(lifePublicationProblems({ ...request, story: source, draft: { ...draft, title: "27 năm sau, con trai đóng sầm cổng" } })).not.toHaveLength(0);
});

/** Truyện và metadata mô phỏng video #10100 của kênh chuyện đời. */
const story10100 = "Cận Tết, nhà nhận 170 đơn bánh tét. Má chồng nói: “Con dâu bất hiếu, ra khỏi bếp đi”. Lạt tre và xương cá còn vương trên chái bếp bỏ trống.";
const title10100 = "170 đơn bánh tét cận Tết, mẹ chồng đuổi con dâu khỏi bếp";
const draft10100 = {
  title: title10100,
  description: "Cận Tết, nhà bà Hai nhận 170 đơn bánh tét. Mẹ chồng bắt con dâu thôi nấu rồi đuổi ra khỏi bếp. Liệu người con dâu ấy còn đường về?",
  tags: ["mẹ chồng nàng dâu", "con dâu bất hiếu", "mẹ chồng đuổi con dâu", "lạt tre xương cá", "chái bếp bỏ trống", "170 đơn cận Tết", "Bánh Tét Nhà Má"],
};
const marks10100 = [{ start: 0, title: "Mở đầu" }, { start: 200, title: "Mẹ chồng đuổi khỏi bếp" }, { start: 410, title: "Con dâu ra đi" }];
const request10100 = { draft: draft10100, story: story10100, channel, genreTags, timestamps: marks10100 };

/** Chuẩn hoá để so cụm có dấu không phân biệt hoa thường. */
const lowered = (text: string) => text.normalize("NFC").toLowerCase();

describe("SEO-RIVAL mô tả khớp thẻ SEO theo mẫu đối thủ (fixture #10100)", () => {
  const meta = composeLifePublication(request10100);

  it("AC-1 dòng đầu là tiêu đề cuối, kế đó là tóm tắt kết bằng câu hỏi", () => {
    const lines = meta.description.split("\n");
    expect(lines[0]).toBe(title10100);
    expect(meta.description).toContain(draft10100.description);
    expect(lines[2]).toBe(draft10100.description);
  });

  it("AC-2 mọi cụm thẻ thể loại xuất hiện trong mô tả", () => {
    const description = lowered(meta.description);
    for (const tag of genreTags) {
      expect(description).toContain(lowered(tag));
    }
  });

  it("AC-3 có 5–8 hashtag không dấu lấy từ thẻ thể loại", () => {
    const hashtags = meta.description.match(/#[a-z0-9]+/g) ?? [];
    expect(hashtags.length).toBeGreaterThanOrEqual(5);
    expect(hashtags.length).toBeLessThanOrEqual(8);
    expect(hashtags).toContain("#truyentuoigia");
    expect(meta.description).toMatch(/^#[a-z0-9]+(?: #[a-z0-9]+)+$/m);
  });

  it("AC-4 thẻ = tên kênh + cụm tìm kiếm của truyện + bộ thể loại, không có thẻ rác", () => {
    expect(meta.tags).toEqual([channel.name, "mẹ chồng nàng dâu", "con dâu bất hiếu", "mẹ chồng đuổi con dâu", ...genreTags]);
    for (const junk of ["lạt tre xương cá", "chái bếp bỏ trống", "170 đơn cận Tết", "Bánh Tét Nhà Má"]) {
      expect(meta.tags).not.toContain(junk);
    }
    expect(meta.tags.length).toBeLessThanOrEqual(16);
  });

  it("AC-4 chỉ có hai cụm đạt thì báo thiếu thẻ riêng của truyện", () => {
    const tags = ["mẹ chồng nàng dâu", "con dâu bất hiếu", "lạt tre xương cá", "chái bếp bỏ trống"];
    expect(lifePublicationProblems({ ...request10100, draft: { ...draft10100, tags } })).toContainEqual(expect.stringContaining("Tags"));
  });

  it("AC-5 giữ phần công bố AI, miễn trừ hư cấu và link đăng ký", () => {
    expect(meta.description).toMatch(/AI/);
    expect(meta.description).toMatch(/phóng tác/iu);
    expect(meta.description).toContain(channel.url + "?sub_confirmation=1");
  });

  it("AC-6 giữ mục lục khi mọi mốc có tên thật", () => {
    expect(meta.description).toContain("00:00 Mở đầu\n03:20 Mẹ chồng đuổi khỏi bếp\n06:50 Con dâu ra đi");
  });

  it.each([
    ["nhãn thứ tự Phần N", [{ start: 0, title: "Phần 1" }, { start: 200, title: "Phần 2" }, { start: 410, title: "Phần 3" }]],
    ["lẫn một nhãn thứ tự", [{ start: 0, title: "Mở đầu" }, { start: 200, title: "Phần 2" }, { start: 410, title: "Con dâu ra đi" }]],
    ["nhãn có dấu vết sản xuất", [{ start: 0, title: "Mở đầu" }, { start: 200, title: "Chương 8" }, { start: 410, title: "Con dâu ra đi" }]],
    ["dưới ba mốc", [{ start: 0, title: "Mở đầu" }, { start: 200, title: "Con dâu ra đi" }]],
    ["mốc đầu không ở 0:00", [{ start: 20, title: "Mở đầu" }, { start: 200, title: "Mẹ đuổi" }, { start: 410, title: "Con dâu ra đi" }]],
  ])("AC-6 bỏ cả mục lục khi %s", (_name, timestamps) => {
    const withoutMarks = composeLifePublication({ ...request10100, timestamps });
    expect(withoutMarks.description).not.toMatch(/^\d+:\d\d /m);
    expect(withoutMarks.description).not.toContain("Phần");
  });

  it("AC-7 mô tả không vượt 5000 byte, mục lục là phần bị bỏ trước", () => {
    const longMarks = Array.from({ length: 120 }, (_item, index) => ({ start: index * 30, title: `Cảnh chuyển biến thứ ${"dài ".repeat(8)}${index}` }));
    const result = composeLifePublication({ ...request10100, timestamps: longMarks });
    expect(Buffer.byteLength(result.description)).toBeLessThanOrEqual(5000);
    expect(result.description).not.toMatch(/^\d+:\d\d /m);
    expect(result.description).toContain(draft10100.description);
  });

  it("AC-1 loại tóm tắt có hashtag tự viết", () => {
    const description = draft10100.description + " #chuyengiadinh";
    expect(lifePublicationProblems({ ...request10100, draft: { ...draft10100, description } })).not.toHaveLength(0);
  });
});

describe("SEO-RIVAL AC-4 thẻ quan hệ phải bám nội dung truyện và trần 16 thẻ", () => {
  const fatherStory = "10 năm sau, con trai đóng sầm cổng. Ông là ai? Người cha già trắng tay trở về làng và đứng ngoài cổng nhìn con.";
  const fatherDraft = {
    title,
    description: "Người cha già trở về làng sau 10 năm. Con trai đóng sầm cổng khi thấy cha. Liệu ông còn đường về?",
    tags: ["mẹ chồng nàng dâu", "cha già bị con bỏ", "con dâu bất hiếu", "con trai bất hiếu", "mẹ già bị con đuổi", "cha con hối hận"],
  };
  const fatherRequest = { ...request, story: fatherStory, draft: fatherDraft };

  it("AC-4 loại thẻ kể mẹ chồng, con dâu khi truyện chỉ có cha và con", () => {
    const meta = composeLifePublication(fatherRequest);
    expect(meta.tags).toEqual([channel.name, "cha già bị con bỏ", "con trai bất hiếu", "cha con hối hận", ...genreTags]);
  });

  it("AC-4 chỉ còn hai thẻ bám truyện thì báo thiếu thẻ riêng", () => {
    const tags = ["mẹ chồng nàng dâu", "con dâu bất hiếu", "mẹ già bị con đuổi", "cha già bị con bỏ", "con trai bất hiếu"];
    expect(lifePublicationProblems({ ...fatherRequest, draft: { ...fatherDraft, tags } })).toContainEqual(expect.stringContaining("Tags"));
  });

  it("AC-4 nhận má chồng trong truyện là mẹ chồng trong thẻ", () => {
    const meta = composeLifePublication(request10100);
    expect(meta.tags).toContain("mẹ chồng nàng dâu");
  });

  it("AC-4 tối đa 16 thẻ nhưng vẫn đủ tên kênh và cả bộ thể loại", () => {
    const tags = ["mẹ chồng nàng dâu", "con dâu bất hiếu", "mẹ chồng đuổi con dâu", "con dâu bị đuổi", "mẹ già bị con đuổi", "mẹ chồng bất hiếu"];
    const meta = composeLifePublication({ ...request10100, draft: { ...draft10100, tags } });
    expect(meta.tags.length).toBeLessThanOrEqual(16);
    expect(meta.tags[0]).toBe(channel.name);
    expect(meta.tags).toEqual(expect.arrayContaining([...genreTags]));
  });
});

describe("SEO-RIVAL AC-7 mục lục trên đường render tôn trọng trần byte", () => {
  const baseDescription = ["Tóm tắt ngắn.", AI_NOTE, "Đăng ký kênh."].join("\n\n");
  const bigLines = Array.from({ length: 80 }, (_item, index) => `${String(Math.floor(index / 60)).padStart(2, "0")}:${String(index % 60).padStart(2, "0")} Cảnh chuyển biến ${"dài ".repeat(8)}${index}`).join("\n");

  it("AC-7 bỏ mục lục khi chèn làm mô tả vượt 5000 byte trừ phần dành cho ghi công", () => {
    const result = appendLifeTimestampLines({ description: baseDescription, lines: bigLines });
    expect(result).toBe(baseDescription);
  });

  it("AC-6 vẫn chèn mục lục đạt chuẩn khi còn chỗ", () => {
    const lines = "00:00 Mở đầu\n01:05 Cổng đóng\n03:10 Cha ra đi";
    const result = appendLifeTimestampLines({ description: baseDescription, lines });
    expect(result).toContain(lines);
    expect(result.indexOf(lines)).toBeLessThan(result.indexOf(AI_NOTE));
  });
});

describe("SEO-RIVAL AC-4 từ chỉ quan hệ không đoán bừa", () => {
  const storyHead = "10 năm sau, con trai đóng sầm cổng. Ông là ai? ";
  const baseTags = ["mẹ già bị con đuổi", "con trai bất hiếu", "mẹ con hối hận"];
  const relationDraft = { title, description: "Người mẹ già bị đuổi khỏi nhà sau 10 năm. Con trai đóng sầm cổng. Liệu bà còn đường về?", tags: baseTags };

  it.each([
    ["ba là số đếm (Ba năm sau)", "Ba năm sau, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba là số đếm (Ba mươi năm sau)", "Ba mươi năm sau, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba là số đếm (ba triệu)", "Mẹ già có ba triệu, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba là số đếm (ba hôm)", "Ba hôm sau, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba là số đếm (ba sào)", "Mẹ già có ba sào ruộng, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba trong thành ngữ (ba chân bốn cẳng)", "Mẹ già ba chân bốn cẳng chạy, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba là lượng từ (ba anh em)", "Ba anh em đuổi mẹ già khỏi nhà.", "cha già bị con bỏ", false],
    ["ba trong từ ghép (ba lô)", "Mẹ già đeo ba lô, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba mẹ con là số đếm", "Ba mẹ con dắt nhau đi, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba má con là số đếm", "Ba má con bà dọn đi, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["với ba đứa con là số đếm", "Mẹ già sống với ba đứa con, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["của ba người con là số đếm", "Gia tài của ba người con chia xong, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["nhớ ba năm trước là số đếm", "Mẹ nhớ ba năm trước, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba mẹ (không có con theo sau) là cha", "Ba mẹ tôi già rồi, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", true],
    ["với ba anh em là số đếm", "Mẹ già sống với ba anh em, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["của ba chị em là số đếm", "Mẹ của ba chị em già rồi, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["thương ba bà cháu là số đếm", "Mẹ già thương ba bà cháu, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (thứ ba, mẹ)", "Thứ ba, mẹ già đi chợ rồi bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (sáng thứ ba mẹ)", "Sáng thứ ba mẹ già lên tỉnh, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (tháng ba của năm ấy)", "Tháng ba của năm ấy, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (mùng ba mẹ)", "Mùng ba mẹ già đi chùa, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (lần thứ ba, mẹ)", "Lần thứ ba, mẹ già gọi điện rồi bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (thứ ba tôi)", "Thứ ba tôi về thăm, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (chia làm ba, mẹ)", "Chia làm ba, mẹ già một phần, rồi bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (một hai ba, mẹ)", "Một hai ba, mẹ già đếm, rồi bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (thương ba thế hệ)", "Mẹ già thương ba thế hệ, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (bàn thờ ba đời)", "Bàn thờ ba đời của mẹ già bị con trai đập, mẹ bị đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (với ba bao gạo)", "Mẹ già với ba bao gạo bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (của ba thửa ruộng)", "Giấy tờ của ba thửa ruộng mất, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (nhớ ba tấm ảnh)", "Mẹ già nhớ ba tấm ảnh cũ, bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba không phải cha (của ba vợ chồng)", "Nhà của ba vợ chồng, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", false],
    ["ba là cha (con nhớ ba.)", "Con nhớ ba. Mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", true],
    ["ba là cha (giỗ ba)", "Giỗ ba năm nay, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", true],
    ["nhà chồng khi có dấu phẩy chen giữa", "Về nhà, chồng chị không nói gì, mẹ già bị con trai đuổi.", "chuyện nhà chồng bất hiếu", false],
    ["ba là cha khi gọi (Ba ơi)", "Ba ơi, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", true],
    ["ba là cha khi xưng (ba tôi)", "Ba tôi mất sớm, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", true],
    ["ba là cha khi sở hữu (của ba)", "Căn nhà của ba bị bán, mẹ già bị con trai đuổi khỏi nhà.", "cha già bị con bỏ", true],
    ["thẻ mẹ kế khi truyện chỉ có mẹ ruột", "Mẹ già bị con trai đuổi khỏi nhà.", "mẹ kế bất hiếu", false],
    ["thẻ mẹ kế khi truyện có mẹ kế", "Mẹ kế già bị con trai đuổi khỏi nhà.", "mẹ kế bất hiếu", true],
    ["nàng dâu khi truyện chỉ có hái dâu", "Mẹ già hái dâu, bị con trai đuổi.", "nàng dâu bất hiếu", false],
    ["nàng dâu khi truyện có con dâu", "Mẹ già bị con dâu đuổi khỏi nhà.", "nàng dâu bất hiếu", true],
    ["nhà chồng khi nhà và chồng đứng rời", "Mẹ già bị con trai đuổi, nhà bên chồng.", "chuyện nhà chồng bất hiếu", false],
    ["nhà chồng khi truyện có nhà chồng", "Mẹ già bị con trai đuổi về nhà chồng.", "chuyện nhà chồng bất hiếu", true],
  ])("AC-4 %s", (_name, storyTail, extraTag, expected) => {
    const meta = composeLifePublication({ ...request, story: storyHead + storyTail, draft: { ...relationDraft, tags: [...baseTags, extraTag] } });
    expect(meta.tags.includes(extraTag)).toBe(expected);
  });
});
