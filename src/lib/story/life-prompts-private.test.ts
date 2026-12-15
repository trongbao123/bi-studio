import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { installPromptPack, promptList } from "@/lib/prompts/store";
import type { PromptEntries } from "@/lib/prompts/store";
import { buildFixturePack } from "../../../tests/fixtures/prompt-pack";
import { lifeMetaSystem, lifeOpeningCheck, lifeScriptRules, lifeWriterSystem } from "./life";
import { lifeDoctorPrompt } from "./life-doctor";
import { lifeTitleRule } from "./life-title";
import { lifeTeaserPrompt, lifeTeaserSchema } from "./life-teaser-step";
import { lifePromiseOf } from "./life-promise";

/** Integration opt-in: private text stays outside the repository and never needs database access. */
const PRIVATE_PACK_PATH = process.env.BI_PROMPTS_FILE;

/** Assertions use booleans so a failure cannot print proprietary prompt text. */
function expectRadioContract(text: string): void {
  expect(/1300/.test(text)).toBe(true);
  expect(/tên/i.test(text)).toBe(true);
  expect(/tuổi/i.test(text)).toBe(true);
  expect(/quê|nơi (ở|sống)/i.test(text)).toBe(true);
  expect(/hoàn cảnh/i.test(text)).toBe(true);
  expect(/xung đột|biến cố/i.test(text)).toBe(true);
  expect(/(tối đa|không quá) (hai|2) câu tả cảnh/i.test(text)).toBe(true);
}

it("scripts không chứa chỉ dẫn biên tập kể cả khi diễn đạt khác pack", () => {
  const editorialRules = [
    /(?:tối đa|không quá)\s+(?:hai|2)\s+câu (?:miêu )?tả cảnh/iu,
    /giới thiệu.{0,12}tên.{0,12}tuổi.{0,25}trong cảnh/iu,
    /(?:dùng|sử dụng) chữ số.{0,18}tuổi/iu,
    /(?:nén|rút gọn).{0,15}chi tiết đồ vật/iu,
  ];
  const files = execFileSync("git", ["ls-files", "-z", "--", "scripts/"], { encoding: "utf8" }).split("\0").filter(Boolean);
  const leaks = files.filter(file => {
    const source = readFileSync(file, "utf8");
    return editorialRules.some(rule => rule.test(source));
  });
  expect(leaks).toEqual([]);
});

describe.skipIf(!PRIVATE_PACK_PATH)("LIFE-TRAILER-OPENING effective private prompt contracts", () => {
  beforeEach(() => {
    const entries = JSON.parse(readFileSync(PRIVATE_PACK_PATH!, "utf8")) as PromptEntries;
    installPromptPack(entries);
  });
  afterEach(() => installPromptPack(buildFixturePack()));

  it("AC-2 Writer, opening Editor, script rules and Doctor all require the radio body opening", () => {
    const prompts = [
      lifeWriterSystem({ style: "", targetWords: 11000 }),
      JSON.stringify(lifeOpeningCheck()),
      lifeScriptRules().join("\n"),
      JSON.stringify(lifeDoctorPrompt({ paras: ["Nội dung thử."] })),
    ];
    for (const text of prompts) {
      expectRadioContract(text);
      expect(/không mở bằng lý lịch|không mở bằng tự giới thiệu|không mở đầu bằng tự giới thiệu/i.test(text)).toBe(false);
    }
  });

  it("AC-1 Writer supplies two canonical numeric facts with units in the body", () => {
    const system = lifeWriterSystem({ style: "", targetWords: 11000 });
    expect(/(ít nhất|tối thiểu) (hai|2) dữ kiện/i.test(system)).toBe(true);
    expect(/chữ số.{0,60}đơn vị/i.test(system)).toBe(true);
  });

  it("AC-2 literal self introduction is allowed by the effective opening lexicon", () => {
    const pack = JSON.parse(readFileSync(PRIVATE_PACK_PATH!, "utf8")) as PromptEntries;
    const phrases = pack["life.opening_banned_phrases"];
    const text = JSON.stringify(phrases);
    expect(/Tôi tên là|Tên tôi là|Tôi năm nay/i.test(text)).toBe(false);
  });

  it("AC-3 title requires a concrete twist detail and prohibits generic tails", () => {
    const rule = lifeTitleRule();
    expect(/chi tiết.{0,30}(bước ngoặt|đảo chiều|twist)|(?:bước ngoặt|đảo chiều|twist).{0,30}cụ thể/i.test(rule)).toBe(true);
    expect(/cấm.{0,80}(sững sờ|chết lặng)/i.test(rule)).toBe(true);
  });

  it("AC-3 effective meta instructions preserve concrete title details", () => {
    const system = lifeMetaSystem();
    expect(/chi tiết.{0,30}bước ngoặt.{0,20}cụ thể/i.test(system)).toBe(true);
    expect(/cấm.{0,80}(sững sờ|chết lặng)/i.test(system)).toBe(true);
  });

  it.each(["cái kết đắng", "cái kết bất ngờ", "cái kết không ai ngờ"])("AC-2 title and meta reject the standalone generic tail: %s", tail => {
    for (const text of [lifeTitleRule(), lifeMetaSystem()]) {
      expect(text.toLowerCase().includes(tail)).toBe(true);
    }
  });

  it("Writer chọn kiểu mở từ xung đột, có tên kênh và giữ lại đáp án", () => {
    const promise = lifePromiseOf({ title: "Mẹ Đòi Con Trả Nhà", outline: "Lời hứa: mẹ đòi con trả nhà." });
    const request = lifeTeaserPrompt({ body: "Bà Hà 52 tuổi, sau 10 năm bị con trai đòi nhà.", promise, narratorFirstPerson: false, channelName: "Đài Hoa Gạo" });
    const text = request.system + request.prompt;
    for (const term of ["TRAILER", "MID_SCENE", "CLOCK", "Đài Hoa Gạo", "20 giây", "6 từ"]) {
      expect(text.includes(term)).toBe(true);
    }
    const samples = promptList(LifePromptKey.TrailerVoiceSamples);
    const sourceIds = samples.map(sample => /YouTube ([A-Za-z0-9_-]{11})(?=,|\s|$)/u.exec(sample)?.[1]);
    expect(samples.length).toBe(4);
    expect(sourceIds.every(Boolean)).toBe(true);
    expect(new Set(sourceIds).size).toBe(4);
    for (const sample of samples) {
      expect(text.includes(sample)).toBe(true);
    }
    expect(/không chép|cấm chép/i.test(text)).toBe(true);
    expect(/đúng năm nhịp|tối đa 3 tên/i.test(text)).toBe(false);
    expect(/giữ.{0,20}đáp án/i.test(text)).toBe(true);
    expect(/đúng một câu hỏi hướng trực tiếp tới khán giả/i.test(text)).toBe(false);
  });

  it("trailer có thể dùng giọng người dẫn khi thân xưng tôi và gọi đúng tên trong nguồn", () => {
    const promise = lifePromiseOf({ title: "Mẹ Đòi Con Trả Nhà", outline: "Lời hứa: mẹ đòi con trả nhà." });
    const request = lifeTeaserPrompt({ body: "Tôi là Hà, 52 tuổi.", promise, narratorFirstPerson: true, channelName: "Đài Hoa Gạo" });
    expect(/người dẫn.{0,36}ngôi ba/i.test(request.prompt)).toBe(true);
    expect(/protagonist.{0,20}đúng tên.{0,35}trong thân/i.test(request.prompt)).toBe(true);
    expect(/thiếu lời giới thiệu.{0,50}giới thiệu người kể/i.test(request.prompt)).toBe(true);
  });

  it("schema giữ kiểu Writer chọn và mặc định TRAILER khi thiếu kiểu", () => {
    const reply = { trailer: "Mở đầu thử", protagonist: "Hà", bridge: "Mời nghe truyện." };
    const schema = lifeTeaserSchema();
    expect(schema.parse(reply)).toMatchObject({ openingStyle: "TRAILER" });
    for (const openingStyle of ["MID_SCENE", "CLOCK"]) {
      expect(schema.parse({ ...reply, openingStyle })).toMatchObject({ openingStyle });
    }
    expect(schema.safeParse({ ...reply, openingStyle: "OTHER" }).success).toBe(false);
  });
});
