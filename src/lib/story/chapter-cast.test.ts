import { describe, expect, it } from "vitest";
import { chapterCast, type CastBible } from "./chapter-cast";
import { ChapterCastSource } from "./enums/ChapterCastSource.enum";
import { ChapterCastTrait } from "./enums/ChapterCastTrait.enum";

const character = (name: string, role = "vai") => ({
  name, role, want: `${name} muốn`, need: `${name} cần`, fear: `${name} sợ`, flaw: `${name} yếu`, past: "", hidden: "", moralLimit: "", hardChoice: "",
});
const bible = (...names: string[]): CastBible => ({ characters: names.map((name) => character(name)) });

describe("AC-11 chapterCast", () => {
  it("có hồ sơ: mỗi nhân vật có tên, vai và 4 đặc điểm Muốn/Cần/Sợ/Điểm yếu đánh dấu AI", () => {
    const cast = chapterCast({ title: "Bà Sen", outline: "", bible: bible("Bà Sen", "Trâm") });
    expect(cast.source).toBe(ChapterCastSource.Bible);
    expect(cast.members.map((member) => member.name)).toEqual(["Bà Sen", "Trâm"]);
    expect(cast.members[0].role).toBe("vai");
    expect(cast.members[0].traits).toEqual([
      { trait: ChapterCastTrait.Want, value: "Bà Sen muốn", fromAi: true },
      { trait: ChapterCastTrait.Need, value: "Bà Sen cần", fromAi: true },
      { trait: ChapterCastTrait.Fear, value: "Bà Sen sợ", fromAi: true },
      { trait: ChapterCastTrait.Flaw, value: "Bà Sen yếu", fromAi: true },
    ]);
  });

  it("không hồ sơ: tên tách từ dàn ý (sau danh xưng), không đặc điểm, ghi nguồn dàn ý", () => {
    const cast = chapterCast({ title: "Ông Bảy Bị Vu", outline: "Người kể: ngôi thứ ba về bà Sen, 73 tuổi\n- ông Bảy gặp bà Sen", bible: null });
    expect(cast.source).toBe(ChapterCastSource.Outline);
    expect(cast.members.map((member) => member.name)).toEqual(["Sen", "Bảy"]);
    expect(cast.members.every((member) => member.role === null && member.traits.length === 0)).toBe(true);
  });

  it("hồ sơ rỗng nhân vật → coi như không có hồ sơ", () => {
    const cast = chapterCast({ title: "Bà Sen", outline: "", bible: { characters: [] } });
    expect(cast.source).toBe(ChapterCastSource.Outline);
    expect(cast.members.map((member) => member.name)).toEqual(["Sen"]);
  });

  it("không hồ sơ, không tên → nguồn None, danh sách rỗng", () => {
    const cast = chapterCast({ title: "Hàng xóm đổ bê tông", outline: "- một nhịp", bible: null });
    expect(cast).toEqual({ source: ChapterCastSource.None, members: [] });
  });

  it("tiêu đề viết hoa từng chữ không sinh tên giả khi dàn ý đã có tên; dòng cuối không nối với dòng sau", () => {
    const cast = chapterCast({ title: "Hai Con Trai Đẩy Lượt Nuôi Mẹ Ra Bến Xe, Bà Tự Đi Thuê", outline: "Người kể: ngôi thứ ba về bà Sen\nXung đột: con dâu lập lịch nuôi mẹ\nHành động gây xung đột: chia việc", bible: null });
    expect(cast.members.map((member) => member.name)).toEqual(["Sen"]);
  });

  it("tên trùng chỉ giữ một lần", () => {
    const cast = chapterCast({ title: "Bà Sen", outline: "- bà Sen đi, bà Sen về", bible: null });
    expect(cast.members.map((member) => member.name)).toEqual(["Sen"]);
  });
});
