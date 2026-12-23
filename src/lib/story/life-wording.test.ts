import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chapter, Series } from "@/db/schema";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { lifeChapterPrompt, lifeOpeningCheck, lifeOutlinePrompt } from "./life";
import { lifeDoctorCriteria } from "./life-doctor";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { currentLifeWording, staleLifeWording, warnStaleLifePrompt } from "./life-wording";

const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

beforeEach(() => warn.mockClear());
afterEach(() => installPromptPack(buildFixturePack()));

describe("câu chữ cũ trong kho được thay theo mục tiêu của truyện", () => {
  it.each([
    ["mỗi truyện khoảng 1 tiếng (~9.000 từ), liền mạch", 17000, "mỗi truyện khoảng 90 phút (~17.000 từ), liền mạch"],
    ["cho truyện ~2 giờ (~25.000 từ): mở", 17000, "cho truyện khoảng 90 phút (~17.000 từ): mở"],
    ["độ dài khoảng 25.000 từ, khoảng 2 giờ. Hết", 17000, "độ dài khoảng 17.000 từ, khoảng 90 phút. Hết"],
    ["truyện khoảng 2 giờ (~25.000 từ)", 25000, "truyện khoảng 135 phút (~25.000 từ)"],
  ])("%s → %i", (source, target, expected) => {
    expect(currentLifeWording({ source, targetWords: target })).toBe(expected);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["truyện dài hai tiếng, BÍ-MẬT-KHO", "độ dài tính bằng giờ"],
    ["chừng 25 nghìn chữ, BÍ-MẬT-KHO", "độ dài tính bằng từ"],
    ["BÍ-MẬT-KHO rồi Mọi chuyện bắt đầu từ đó", "cụm mở quay ngược"],
  ])("không còn khớp thì cảnh báo tên khoá và loại, không in nội dung: %s", (source, kind) => {
    installPromptPack({ ...buildFixturePack(), "life.opening_editor": { t: source } });

    warnStaleLifePrompt(LifePromptKey.OpeningEditor);

    expect(warn).toHaveBeenCalledOnce();
    const logged = warn.mock.calls.flat().join(" ");
    expect(logged).toContain("life.opening_editor");
    expect(logged).toContain(kind);
    expect(logged).not.toContain("BÍ-MẬT-KHO");
  });

  it("trang theo dõi liệt kê đúng nguồn còn câu chữ cũ", () => {
    installPromptPack({ ...buildFixturePack(), "life.opening_editor": { t: "mở bằng Mọi chuyện bắt đầu ngày đó" } });

    expect(staleLifeWording(["khoảng 1 tiếng (~9.000 từ)"])).toEqual(["life.opening_editor"]);
    expect(staleLifeWording(["dài ba tiếng"])).toContain("Định hướng kênh");
  });

  it("định hướng kênh đưa cho người viết mang độ dài của truyện đang viết", () => {
    const series = { genre: "Chuyện đời", title: "Kênh", bible: "mỗi truyện khoảng 1 tiếng (~9.000 từ)", style: "", targetWords: 17000 } as unknown as Series;
    const chapter = { number: 40, title: "Chương", outline: "dàn ý", elderProfile: null, storyBible: null } as unknown as Chapter;
    installPromptPack({ ...buildFixturePack(), "life.chapter_prompt": buildFixturePack()["life.chapter_prompt"] });

    expect(lifeChapterPrompt(series, chapter).prompt).toContain("khoảng 90 phút (~17.000 từ)");
  });
});

describe("log công khai không mang chữ prompt, dàn ý hay định hướng kênh", () => {
  const SECRET = "BÍ-MẬT-KHO";
  const spies = (["log", "info", "warn", "error"] as const).map(level => vi.spyOn(console, level).mockImplementation(() => undefined));
  const logged = () => spies.flatMap(spy => spy.mock.calls.map(call => call.map(String).join(" "))).join(" ");
  const series = { genre: "Chuyện đời", title: "Kênh", bible: `${SECRET} dài hai tiếng`, style: "", targetWords: 17000 } as unknown as Series;

  beforeEach(() => spies.forEach(spy => spy.mockClear()));

  it("mọi đường dựng prompt chỉ nêu tên nguồn", () => {
    const stale = { t: `${SECRET} 25 nghìn chữ` };
    const fixture = buildFixturePack();
    const outline = fixture["life.outline_prompt"] as { t: string };
    installPromptPack({ ...fixture, "life.opening_editor": stale, "life.outline_prompt": { t: `${outline.t} ${stale.t}` }, "life.doctor_criteria": { list: Array.from({ length: 6 }, () => stale.t) } });

    lifeOpeningCheck();
    lifeDoctorCriteria();
    lifeOutlinePrompt(series, [], 1);

    expect(logged()).toContain("life.outline_prompt");
    expect(logged()).toContain("Định hướng kênh");
    expect(logged()).not.toContain(SECRET);
  });

  it("dàn ý truyện có chữ hai giờ không kích cảnh báo", () => {
    const clean = { ...series, bible: "Định hướng" } as Series;

    lifeOutlinePrompt(clean, [{ number: 1, title: "Đợi hai giờ", outline: "chờ 3 giờ ở bến" }], 1);

    expect(logged()).toBe("");
  });
});
