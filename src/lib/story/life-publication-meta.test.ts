import { describe, expect, it } from "vitest";
import { cleanTags } from "@/lib/youtube-tags";
import { composeLifePublication, lifePublicationProblems } from "./life-publication-meta";

const title = "10 năm sau, con trai đóng sầm cổng hỏi tôi: “Ông là ai?”";
const channel = { name: "Chuyện Đời Lắng Đọng", url: "https://www.youtube.com/@ChuyenDoi" };
const audienceTags = ["tuổi già", "tâm sự người già", "chuyện gia đình", "truyện đêm khuya", "truyện tuổi già", "chuyện vợ chồng"];
const story = "10 năm sau, con trai đóng sầm cổng. Ông là ai? Người chồng trắng tay trở về làng, gặp lại vợ cũ và mẹ chồng.";
const draft = {
  title,
  description: "Người chồng trắng tay trở về làng. Con trai đóng sầm cổng khi thấy cha. Người vợ cũ đứng nhìn.",
  tags: ["chồng trắng tay", "vợ cũ", "con trai đóng sầm cổng"],
};
const request = { draft, story, channel, audienceTags, timestamps: [{ start: 65, title: "Đứa con đóng cổng" }] };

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
    expect(meta.tags).toEqual([channel.name, ...draft.tags, ...audienceTags]);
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
    expect(lifePublicationProblems({ ...request, draft: { ...draft, tags: [...audienceTags, "ca ghép gan", "dãy nhà trọ", "trưởng khoa"] } })).not.toHaveLength(0);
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
