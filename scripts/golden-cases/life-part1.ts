import { z } from "zod";
import * as anti from "@/lib/story/life-anti-template";
import * as audience from "@/lib/story/life-audience";
import * as bible from "@/lib/story/life-bible";
import * as core from "@/lib/story/life";
import * as direction from "@/lib/story/life-direction";
import * as motif from "@/lib/story/life-motif";
import { CLIMAX_LINE_LABEL, GROUP_LINE_LABEL } from "@/lib/story/life-rotation";
import * as thumb from "@/lib/story/life-thumb";
import * as title from "@/lib/story/life-title";
import { joinGolden, type GoldenCase } from "./golden-case";
import { AVOID, BIBLE_TEXT, CHAPTER, CHAPTER_PROMPT_FN, CLIMAX_NAMES, CONTINUE_TASK_FN, COUNT_FEW, COUNT_MANY, ENDING_SAMPLES, GROUP_NAMES, LONG_TARGET, OUTLINE_PROMPT_FN, SERIES, SHORT_TARGET, WRITER_SYSTEM_FN, WRITTEN_FINAL, WRITTEN_MIDDLE, bannedPhrases, call, callJson, callLines, clichePhrases, json, legacy, legacyJson, legacyLines, lines, openingBannedPhrases, overusedObjects, previousStories } from "./life-support";

/** Tên cũ/mới của hằng/hàm truyện thử nghiệm. */
const PILOT_NAMES = ["LIFE_PILOT", "lifePilot"] as const;
/** Tên cũ/mới của hằng/hàm 7 điều về người gây xung đột. */
const CONFLICT_NAMES = ["LIFE_CONFLICT_FIELDS", "lifeConflictFields"] as const;
/** Tên hàm đoán giọng người kể. */
const VOICE_FN = "lifeVoice";
/** Văn bản không rõ giới tính người kể. */
const VOICE_TEXT = "Chiều muộn.";
/** Tên hàm dựng yêu cầu thumbnail. */
const THUMB_REQUEST_FN = "lifeThumbRequest";
/** Đầu vào thumbnail giả. */
const THUMB_INPUT = { channel: "Kênh", videoTitle: "Tiêu đề", chapterTitle: "Chương", outline: "Dàn ý", summary: "Tóm tắt", content: "Nội dung", textRule: "Luật chữ" };
/** Tiêu đề thử cho lint tiêu đề (lộ kết quả, số tập, bệnh tật, câu hỏi đồ vật, bình thường, quá dài). */
const TITLE_SAMPLES = ["Cuối cùng bà vẫn bị đuổi khỏi nhà", "Tập 3 bệnh viện nhập viện", "Con dâu hỏi gì trong hộp là gì", "Tiêu đề bình thường khác hẳn", "Tiêu đề bình thường khác hẳn mà dài thêm cho vượt quá chín mươi ký tự cho chắc chắn nhé"];
/** Tiêu đề gần đây dùng để kiểm trùng. */
const RECENT_TITLES = ["Con dâu đuổi mẹ chồng, Nghẹn Ngào"];

/** Lỗi tiêu đề của từng tiêu đề mẫu. */
function titleProblems(): string[][] {
  return TITLE_SAMPLES.map(item => call<string[]>(title, "lifeTitleProblems", item, RECENT_TITLES));
}

/** Mẫu golden nhóm life (phần 1). */
export const LIFE_GOLDEN_CASES_1: GoldenCase[] = [
  {
    name: "life-anti-lists",
    run: () => {
      const sections = {
      banned: lines(bannedPhrases()),
      cliche: lines(clichePhrases()),
      opening: lines(openingBannedPhrases()),
      overused: lines(overusedObjects()),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-anti-rules",
    run: () => {
      const sections = {
      rule: legacy<string>(anti, "LIFE_ANTI_TEMPLATE_RULE", "lifeAntiTemplateRule"),
      narrator: legacy<string>(anti, "LIFE_NARRATOR_ROLE_RULE", "lifeNarratorRoleRule"),
      avoidBlock: anti.lifeAvoidBlock(AVOID),
      emptyObjects: anti.lifeAvoidBlock({ stories: [{ title: "D", objects: [], opening: "Một." }] }),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-anti-issues",
    run: () => {
      const banned = bannedPhrases();
      const opening = openingBannedPhrases();
      const overused = overusedObjects();
      const previous = "Ngày chôn chồng xong, tôi mới biết ông ấy còn một đứa con trai. Nó đứng trước cổng nhà.";
      const text = `${banned[0]}. ${opening[0]} năm mươi tuổi. Ngày chôn chồng xong, tôi mới biết gì đó.`;
      const central = `${overused[0]} cũ. ${overused[0]} ấy nặng. Tôi mở ${overused[0]}.`;

      return joinGolden({
        opening: lines(anti.lifeOpeningIssues(text, [previous])),
        closing: lines(anti.lifeClosingIssues(`Chiều ấy. ${previous}`, [previous])),
        central: lines(anti.centralObjects(central)),
      });
    },
  },

  {
    name: "life-direction-rules",
    run: () => {
      const sections = {
      identity: legacy<string>(direction, "LIFE_IDENTITY_RULE", "lifeIdentityRule"),
      protagonist: legacy<string>(direction, "LIFE_PROTAGONIST_RULE", "lifeProtagonistRule"),
      conflict: legacy<string>(direction, "LIFE_CONFLICT_RULE", "lifeConflictRule"),
      escalation: legacy<string>(direction, "LIFE_ESCALATION_RULE", "lifeEscalationRule"),
      motif: legacy<string>(direction, "LIFE_MOTIF_RULE", "lifeMotifRule"),
      group: legacy<string>(direction, "LIFE_GROUP_RULE", "lifeGroupRule"),
      brief: legacy<string>(direction, "LIFE_DIRECTION_BRIEF", "lifeDirectionBrief"),
      writer: legacy<string>(direction, "LIFE_WRITER_DIRECTION", "lifeWriterDirection"),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-direction-style",
    run: () => {
      const sections = {
      master: legacy<string>(direction, "LIFE_STYLE_MASTER", "lifeStyleMaster"),
      compact: legacy<string>(direction, "LIFE_STYLE_COMPACT", "lifeStyleCompact"),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-direction-data",
    run: () => {
      const snapshot = {
      acts: legacyLines(direction, "LIFE_ACTS", "lifeActs"),
      actLines: callLines(direction, "lifeActLines", SHORT_TARGET),
      conflict: legacyJson(direction, ...CONFLICT_NAMES),
      climax: legacyJson(direction, ...CLIMAX_NAMES),
      groups: legacyJson(direction, ...GROUP_NAMES),
      relic: legacyJson(direction, "LIFE_RELIC_CUES", "lifeRelicCues"),
      tropes: legacyJson(direction, "LIFE_FORBIDDEN_TROPES", "lifeForbiddenTropes"),
      disqualifiers: legacyJson(direction, "LIFE_DISQUALIFIERS", "lifeDisqualifiers"),
      };

      return joinGolden(snapshot);
    },
  },

  {
    name: "life-core-rules",
    run: () => {
      const snapshot = {
      endings: json(Array.from({ length: ENDING_SAMPLES }, (_item, index) => call<string>(core, "lifeEnding", index))),
      endingList: legacyLines(core, "LIFE_ENDINGS", "lifeEndings"),
      cta: legacy<string>(core, "LIFE_ENDING_CTA_RULE", "lifeEndingCtaRule"),
      opening: legacyLines(core, "LIFE_OPENING_RULES", "lifeOpeningRules"),
      script: legacyLines(core, "LIFE_SCRIPT_RULES", "lifeScriptRules"),
      check: legacyJson(core, "LIFE_OPENING_CHECK", "lifeOpeningCheck"),
      pacing: callLines(core, "lifePacing", SHORT_TARGET),
      };

      return joinGolden(snapshot);
    },
  },

  {
    name: "life-core-writer",
    run: () => {
      const snapshot = {
      system: call<string>(core, WRITER_SYSTEM_FN, SERIES),
      systemStyled: call<string>(core, WRITER_SYSTEM_FN, { ...(SERIES as object), style: "giọng riêng" }),
      chapter: callJson(core, CHAPTER_PROMPT_FN, SERIES, CHAPTER),
      chapterAvoid: callJson(core, CHAPTER_PROMPT_FN, SERIES, CHAPTER, AVOID, BIBLE_TEXT),
      finalTask: call<string>(core, CONTINUE_TASK_FN, WRITTEN_FINAL, LONG_TARGET),
      middleTask: call<string>(core, CONTINUE_TASK_FN, WRITTEN_MIDDLE, LONG_TARGET),
      };

      return joinGolden(snapshot);
    },
  },

  {
    name: "life-core-outline",
    run: () => {
      const snapshot = {
      empty: callJson(core, OUTLINE_PROMPT_FN, SERIES, [], COUNT_FEW),
      full: json(call<unknown>(core, OUTLINE_PROMPT_FN, SERIES, previousStories(), COUNT_MANY, { avoid: AVOID, audience: "Khối khán giả thử" })),
      };

      return joinGolden(snapshot);
    },
  },

  {
    name: "life-core-consts",
    run: () => {
      const sections = {
      style: legacy<string>(core, "LIFE_STYLE", "lifeStyle"),
      voiceStyle: legacy<string>(core, "LIFE_VOICE_STYLE", "lifeVoiceStyle"),
      narrator: legacy<string>(core, "LIFE_NARRATOR_STYLE", "lifeNarratorStyle"),
      bible: legacy<string>(core, "LIFE_BIBLE", "lifeBible"),
      premise: legacy<string>(core, "LIFE_PREMISE", "lifePremise"),
      pilot: legacyJson(core, ...PILOT_NAMES),
      pilotOutline: call<string>(core, "pilotOutline", legacy<{ title: string }[]>(core, ...PILOT_NAMES)[0]),
      art: legacy<string>(core, "LIFE_ART_STYLE", "lifeArtStyle"),
      meta: legacy<string>(core, "LIFE_META_SYSTEM", "lifeMetaSystem"),
      look: legacy<string>(core, "LIFE_LOOK_RULE", "lifeLookRule"),
      scenes: legacy<string>(core, "LIFE_SCENES_SYSTEM", "lifeScenesSystem"),
      seeds: legacyLines(core, "LIFE_SEEDS", "lifeSeeds"),
      thumbPrompt: legacy<string>(core, "LIFE_THUMB_PROMPT", "lifeThumbPrompt"),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-core-voice",
    run: () => {
      const sections = {
      byTitle: [call<string>(core, VOICE_FN, VOICE_TEXT, "Bà Mẹ Đợi Con"), call<string>(core, VOICE_FN, VOICE_TEXT, "Người Cha Đi Xa")].join("|"),
      byBody: [call<string>(core, VOICE_FN, "Chồng tôi về muộn. Mẹ chồng tôi nói gì đó. Làm vợ khổ lắm."), call<string>(core, VOICE_FN, "Vợ tôi đi vắng. Bố vợ tôi gọi.")].join("|"),
      tie: call<string>(core, VOICE_FN, VOICE_TEXT),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-title-thumb",
    run: () => {
      const sections = {
      titleRule: legacy<string>(title, "LIFE_TITLE_RULE", "lifeTitleRule"),
      thumbRule: legacy<string>(thumb, "LIFE_THUMB_TEXT_RULE", "lifeThumbTextRule"),
      castRule: legacy<string>(thumb, "LIFE_THUMB_CAST_RULE", "lifeThumbCastRule"),
      castField: legacy<string>(thumb, "LIFE_THUMB_CAST_FIELD", "lifeThumbCastField"),
      promptA: legacy<string>(thumb, "LIFE_THUMB_PROMPT_A", "lifeThumbPromptA"),
      promptB: legacy<string>(thumb, "LIFE_THUMB_PROMPT_B", "lifeThumbPromptB"),
      promptC: legacy<string>(thumb, "LIFE_THUMB_PROMPT_C", "lifeThumbPromptC"),
      style: legacyJson(thumb, "LIFE_THUMB_STYLE", "lifeThumbStyle"),
      request: callJson(thumb, THUMB_REQUEST_FN, { ...THUMB_INPUT, characterLook: "Mẹ già", promiseBlock: "Khối hứa" }),
      requestPlain: callJson(thumb, THUMB_REQUEST_FN, THUMB_INPUT),
      fixNumbers: call<string>(thumb, "fixThumbNumbers", "21 năm 60 tuổi MẸ", { title: "Tiêu đề 21", chapterTitle: "x", outline: "y" }),
      problems: json(titleProblems()),
      };

      return joinGolden(sections);
    },
  },
];
