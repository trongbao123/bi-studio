import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { lifeAvoidBlock, lifeAvoidFromStories } from "./life-anti-template";
import { lifeMotifsIn, lifeOutlineMotifSplit, lifeOverusedMotifs, LIFE_MOTIF_MAX_RECENT, LIFE_MOTIF_WINDOW } from "./life-motif";
import { pickLifeDirection, type LifeStoryDirection } from "./life-plot-options";
import { lifeOutlineDirectionIssues } from "./life-rotation";

/** Từ khoá giả (ngắn) cho 12 mô-típ theo thứ tự trong mã; mục nào không dùng thì là từ bịa. */
const TEST_MOTIF_CUES = [
  "chiếc hộp|cái hộp|hộp thiếc|hộp bánh",
  "giấu|giấu giếm",
  "vay|nợ",
  "phong bì",
  "giỗ|đám giỗ",
  "bà tư|bác tư",
  "tkthu1|tkthu2",
  "tksotk1|tksotk2",
  "tkdc1|tkdc2",
  "tknk1|tknk2",
  "tkbenh1|tkbenh2",
  "tkhs1|tkhs2",
];

beforeEach(() => {
  installPromptPack({ ...buildFixturePack(), "life.motif_cues": { list: TEST_MOTIF_CUES } });
});

afterEach(() => installPromptPack(buildFixturePack()));

const BOX_OUTLINE = "- Bà Năm mở chiếc hộp thiếc cũ sau đám giỗ chồng.\n- Con trai giấu nợ.";
const FRESH_OUTLINE = "- Con dâu chặn cửa không cho mẹ chồng vào nhà, anh em tranh nhau mảnh đất.";

function direction(over: Partial<LifeStoryDirection> = {}): LifeStoryDirection {
  return {
    title: "Tiêu đề",
    logline: "Cô con dâu đòi lại quyền quyết định chi tiêu trong nhà.",
    conflictAgent: "Chồng cô kiểm soát toàn bộ tiền lương.",
    motives: "Anh sợ mất quyền.",
    protagonistGoal: "Giữ lại tiền lương.",
    confrontations: ["a", "b", "c", "d"],
    protagonistAction: "Cô mở tài khoản riêng.",
    climax: "Họp họ, anh phải giải trình.",
    consequences: "Anh mất uy tín.",
    ending: "Cô dọn ra ở riêng.",
    difference: "Khác.",
    climaxMechanism: "phan-khang",
    contentGroup: "hon-nhan",
    tropes: [],
    scores: { logic: 7, depth: 7, emotion: 7, surprise: 7 },
    ...over,
  };
}

describe("nhận mô-típ theo nhóm đồng nghĩa", () => {
  it("nhận hộp / giấu / vay nợ / giỗ từ cách nói khác nhau, không nhận 'hồi hộp'", () => {
    expect(lifeMotifsIn("Chiếc hộp bánh quy cũ")).toContain("hop");
    expect(lifeMotifsIn("Bà giấu giếm con suốt mấy năm")).toContain("giau");
    expect(lifeMotifsIn("Anh vay nặng lãi để trả nợ")).toContain("vay-no");
    expect(lifeMotifsIn("Ngày giỗ đầu của ông")).toContain("tang-gio");
    expect(lifeMotifsIn("Bà Tư hàng xóm sang chơi")).toContain("bac-tu");
    expect(lifeMotifsIn("Tôi hồi hộp chờ kết quả")).not.toContain("hop");
  });

  it("minMentions: chỉ tính mô-típ được nhắc đủ số lần", () => {
    const text = "Chiếc hộp thiếc. Cái hộp ấy nặng. Tôi mở hộp thiếc ra.";
    expect(lifeMotifsIn(text, 3)).toContain("hop");
    expect(lifeMotifsIn(`${text}`, 4)).not.toContain("hop");
  });
});

describe("mô-típ dùng quá nhiều trong 5 truyện gần nhất", () => {
  it(`một mô-típ có ở hơn ${LIFE_MOTIF_MAX_RECENT}/${LIFE_MOTIF_WINDOW} truyện gần nhất → quá tay; đúng ${LIFE_MOTIF_MAX_RECENT} thì chưa`, () => {
    expect(lifeOverusedMotifs([BOX_OUTLINE, BOX_OUTLINE, FRESH_OUTLINE, FRESH_OUTLINE, FRESH_OUTLINE])).not.toContain("hop");
    expect(lifeOverusedMotifs([BOX_OUTLINE, BOX_OUTLINE, BOX_OUTLINE, FRESH_OUTLINE, FRESH_OUTLINE])).toContain("hop");
  });

  it("chỉ xét 5 truyện cuối: truyện cũ hơn không tính", () => {
    const old = [BOX_OUTLINE, BOX_OUTLINE, BOX_OUTLINE];
    expect(lifeOverusedMotifs([...old, ...Array(5).fill(FRESH_OUTLINE)])).toEqual([]);
  });
});

describe("loại dàn ý trùng mô-típ", () => {
  const previous = [BOX_OUTLINE, BOX_OUTLINE, BOX_OUTLINE, FRESH_OUTLINE, FRESH_OUTLINE];

  it("giữ dàn ý mới, loại dàn ý có mô-típ quá tay và nêu mô-típ", () => {
    const drafts = [
      { title: "Hộp", outline: "- Cô tìm thấy hộp thiếc trong tủ." },
      { title: "Đất", outline: "- Hai anh em tranh nhau mảnh đất hương hoả." },
    ];
    const { kept, rejected } = lifeOutlineMotifSplit(drafts, previous);
    expect(kept.map((d) => d.title)).toEqual(["Đất"]);
    expect(rejected).toEqual([{ draft: drafts[0], motifs: ["hop"] }]);
  });

  it("loại hết thì giữ dàn ý ít dính nhất để hàng đợi không cạn", () => {
    const drafts = [
      { title: "Nhiều", outline: "- Hộp thiếc, giấu nợ trong đám giỗ." },
      { title: "Ít", outline: "- Hộp thiếc cũ." },
    ];
    const { kept } = lifeOutlineMotifSplit(drafts, [BOX_OUTLINE, BOX_OUTLINE, BOX_OUTLINE, BOX_OUTLINE, BOX_OUTLINE]);
    expect(kept.map((d) => d.title)).toEqual(["Ít"]);
  });

  it("lifeOutlineDirectionIssues báo dàn ý trùng mô-típ", () => {
    const issues = lifeOutlineDirectionIssues([{ title: "Hộp", outline: "- Cô tìm thấy hộp thiếc trong tủ." }], previous);
    expect(issues.some((m) => m.includes("[life.rotation_issue_motif]") && m.includes("Hộp"))).toBe(true);
  });
});

describe("khối 'không dùng lại' nêu mô-típ lặp", () => {
  const boxStory = "Chiếc hộp thiếc cũ. Hộp thiếc ấy nặng. Tôi mở hộp thiếc ra. Một câu nữa.";
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `T${i}`, content: boxStory }));

  it("≥3/5 truyện gần nhất dùng hộp → khối prompt cấm làm đồ vật/bí mật chính", () => {
    const block = lifeAvoidBlock(lifeAvoidFromStories(rows(5)));
    expect(block).toContain("[life.avoid_motif_line]");
    expect(block).toContain("[life.motif_labels#1]");
  });

  it("chưa quá tay → không có dòng mô-típ", () => {
    const mixed = [...rows(2), { title: "X", content: "Chuyện khác hẳn. Hai anh em tranh đất." }];
    expect(lifeAvoidBlock(lifeAvoidFromStories(mixed))).not.toContain("[life.avoid_motif_line]");
  });
});

describe("Architect chọn hướng: bỏ hướng dính mô-típ quá tay", () => {
  it("hướng điểm cao nhưng dính mô-típ lặp bị bỏ khi còn hướng khác", () => {
    const boxy = direction({ logline: "Bà đưa phong bì tiền cho con.", scores: { logic: 9, depth: 9, emotion: 9, surprise: 9 } });
    const fresh = direction({ scores: { logic: 6, depth: 6, emotion: 6, surprise: 6 } });
    expect(pickLifeDirection([boxy, fresh], ["phong-bi"]).index).toBe(1);
    expect(pickLifeDirection([boxy, fresh]).index).toBe(0);
  });

  it("mọi hướng đều dính thì vẫn chọn được", () => {
    const boxy = direction({ logline: "Bà đưa phong bì tiền cho con." });
    expect(pickLifeDirection([boxy, boxy], ["phong-bi"]).index).toBe(0);
  });
});
