import * as architect from "@/lib/story/life-plot-options";
import * as audience from "@/lib/story/life-audience";
import * as bible from "@/lib/story/life-bible";
import * as director from "@/lib/story/life-director";
import * as doctor from "@/lib/story/life-doctor";
import * as motif from "@/lib/story/life-motif";
import * as outlineDoctor from "@/lib/story/life-outline-doctor";
import * as promise from "@/lib/story/life-promise";
import * as reference from "@/lib/story/life-reference";
import * as referenceLesson from "@/lib/story/life-reference-lesson";
import * as revision from "@/lib/story/life-doctor-revision";
import * as rotation from "@/lib/story/life-rotation";
import * as teaser from "@/lib/story/life-teaser";
import * as teaserStep from "@/lib/story/life-teaser-step";
import { joinGolden, type GoldenCase } from "./golden-case";
import { ANALYSIS_COUNT, ARCHITECT_INPUT, BASE_DIALOGUE_PERCENT, BASE_VIEWS, BIBLE, BODY, CLIMAX_CYCLE, DIRECTION, FIXED_ESCALATIONS, FIXED_YEAR, MISSING_CONFLICT_EVERY, NOVEMBER, PROMISE, SNAPSHOT_DATE, TARGET_SCENES, VIDEO_COUNT, call, callJson, callLines, clichePhrases, climaxItems, groupItems, json, legacy, legacyJson, legacyLines, previousOutlines, schemaJson } from "./life-support";

/** Tên hàm dựng khối lời hứa. */
const PROMISE_BLOCK_FN = "lifePromiseBlock";

/** Tên hàm dựng ngữ cảnh Architect. */
const ARCHITECT_CONTEXT_FN = "architectContext";
/** Tên hàm dựng prompt Script Doctor. */
const DOCTOR_PROMPT_FN = "lifeDoctorPrompt";
/** Tên hàm dựng prompt sửa toàn truyện. */
const REVISION_PROMPT_FN = "buildLifeRevisionPrompt";
/** Hồ sơ truyện giả dạng chữ. */
const BIBLE_NOTE = "Hồ sơ thử";
/** Tên cũ/mới của cụm mốc thời gian câu nối. */
const TIME_NAMES = ["LIFE_BRIDGE_TIME_TERMS", "lifeBridgeTimeTerms"] as const;
/** Tên cũ/mới của cụm nhân quả câu nối. */
const CAUSE_NAMES = ["LIFE_BRIDGE_CAUSE_TERMS", "lifeBridgeCauseTerms"] as const;
/** Chữ thumbnail thử cho kiểm vai vế. */
const THUMB_SAMPLES = ["MẸ ĐUỔI DÂU", "BỐ ĐUỔI VỢ", "CON KHÓC"];
/** Chuỗi thử cho dò vai vế. */
const ROLE_SAMPLES = ["Má và bố đuổi mẹ chồng con dâu", "Con đường đàn bà con số", "ông bà cháu dâu rể anh chị em"];

/** Kết quả kiểm vai vế của chữ thumbnail mẫu. */
function keepsResults(): boolean[] {
  return THUMB_SAMPLES.map(item => call<boolean>(promise, "thumbKeepsPromise", item, PROMISE));
}

/** Vai vế dò được của từng chuỗi mẫu. */
function roleResults(): string[][] {
  return ROLE_SAMPLES.map(item => call<string[]>(promise, "promiseRoles", item));
}

/** Tên hàm dựng khối luân phiên. */
const ROTATION_BLOCK_FN = "lifeRotationBlock";
/** Tên hàm dựng khối khán giả. */
const AUDIENCE_BLOCK_FN = "lifeAudienceBlock";
/** Tên hàm kiểm câu nối. */
const BRIDGE_ISSUES_FN = "bridgeIssues";
/** Tên hàm kiểm toàn bộ cổng teaser. */
const TEASER_ISSUES_FN = "lifeTeaserIssues";
/** Tên hàm dựng prompt chọn teaser. */
const TEASER_PROMPT_FN = "lifeTeaserPrompt";
/** Văn bản yên tĩnh không có thoại hay biến cố. */
const QUIET_TEXT = "Một cảnh yên tĩnh không có gì.";
/** Mở đầu thân giả dùng để kiểm câu nối. */
const BODY_OPENING = "Mở đầu thân";
/** Số ký tự đệm của câu nối dài sai ngôi. */
const BRIDGE_PADDING = 60;

/** Tên nhân vật chính dùng nhất quán trong các ca trailer. */
const RADIO_PROTAGONIST_NAME = "Lan";
/** Tên khác để phản chứng phép đối chiếu định danh. */
const RADIO_OTHER_NAME = "Linh";
/** Trailer mới tóm lược nhiều sự việc, không phải đoạn trích nguyên văn từ thân. */
const RADIO_TRAILER = "Mẹ chồng đuổi con dâu ra sân ngay trước cửa nhà. “Chuyện ấy để sau.” Lan 32 tuổi, đã làm dâu được 10 năm. Người chồng từng hứa đứng về phía vợ lại im lặng, để cô một mình thu dọn quần áo sau bữa cơm. Khi Lan chuẩn bị giao chìa khóa, người thợ sửa nhà trở lại đòi tiền công và nhắc đến người đã ký nhận khoản thanh toán cuối. Lời nói ấy khiến mẹ chồng vội đổi giọng, còn chồng cô bước ra chặn cửa. Lan hiểu việc bị đuổi đi có thể liên quan đến một khoản tiền mà cả nhà đang giấu cô. Cô chưa biết người thợ giữ bằng chứng gì, nhưng lần này cô đứng chờ cho tới khi nghe rõ câu trả lời. Vì sao mẹ chồng sợ Lan gặp người thợ ấy?";
/** Thân có định danh, dữ kiện số và đối thoại; không phụ thuộc từ khoá riêng của pack. */
const RADIO_BODY = "Tôi tên là Lan, 32 tuổi, quê ở xóm Đồi, làm dâu đã 10 năm. Mẹ chồng đòi tôi ra khỏi nhà sau bữa cơm.\n— Con trả chìa khóa cho mẹ.\n— Tiền sửa nhà con đã góp thì sao?\n— Chuyện ấy để sau.\n— Con cần nói rõ hôm nay.\nTôi thu dọn quần áo, còn chồng im lặng. Người thợ sửa nhà quay lại hỏi khoản tiền công thiếu và tên người ký nhận thanh toán cuối. Mẹ chồng vội đổi giọng. Chồng bước ra chặn cửa. Tôi nghi ngờ gia đình đang giấu một khoản tiền và quyết định ở lại hỏi cho rõ.";
/** Tên kênh dùng trong lời chào mẫu. */
const RADIO_CHANNEL = "Radio Hoa Gạo";
/** Xung đột đã khóa của chương mẫu. */
const RADIO_PROMISE = { title: "Mẹ chồng đuổi con dâu", scene: "Mẹ chồng đuổi con dâu" };
/** Một câu chuyển cũng định danh nhân vật cho các thân cũ thiếu lời tự giới thiệu. */
const RADIO_TRANSITION = "Hôm nay Radio Hoa Gạo mời quý vị nghe câu chuyện của Lan.";

/** Câu nối có thoại và xưng tôi, dài quá mức. */
function quotedBridge(): string {
  const padding = "x".repeat(BRIDGE_PADDING);
  const text = `"Thoại" ${padding} tôi`;

  return text;
}

/** Hai đoạn thử cho lint câu sáo: một đoạn chứa cụm sáo, một đoạn thường. */
function clicheParagraphs(): string[] {
  const clichePara = `Chị khóc ${clichePhrases()[0]} nhiều lắm.`;

  return [clichePara, "Đoạn thường."];
}

/** Mẫu golden nhóm life (phần 2). */
export const LIFE_GOLDEN_CASES_2: GoldenCase[] = [
  {
    name: "life-promise",
    run: () => {
      const sections = {
      block: call<string>(promise, PROMISE_BLOCK_FN, PROMISE),
      blockNoThumb: call<string>(promise, PROMISE_BLOCK_FN, { ...PROMISE, thumbText: null, roles: [] }),
      roles: json(roleResults()),
      keeps: json(keepsResults()),
      locked: callJson(promise, "lockPromiseOutline", { title: "Mẹ chồng và con dâu", outline: "Lời hứa: cảnh\nChữ thumbnail: BỐ ĐUỔI VỢ" }),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-motif",
    run: () => {
      const sections = {
      motifs: legacyJson(motif, "LIFE_MOTIFS", "lifeMotifs"),
      hits: callLines(motif, "lifeMotifsIn", "Chiếc hộp thiếc, lá thư và di chúc. Trả nợ đám giỗ, ung thư giai đoạn cuối. Chiếc hộp thiếc, lá thư.", 1),
      labels: callLines(motif, "lifeMotifLabels", ["hop", "giau", "khong-co"]),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-architect",
    run: () => {
      const sections = {
      system: legacy<string>(architect, "ARCHITECT_SYSTEM", "architectSystem"),
      context: call<string>(architect, ARCHITECT_CONTEXT_FN, ARCHITECT_INPUT),
      contextPlain: call<string>(architect, ARCHITECT_CONTEXT_FN, { title: "T", outline: "- ý", number: 1 }),
      directions: callJson(architect, "lifeDirectionsPrompt", ARCHITECT_INPUT),
      biblePrompt: callJson(bible, "lifeBiblePrompt", { ...ARCHITECT_INPUT, direction: DIRECTION }),
      bibleText: call<string>(bible, "lifeBibleText", BIBLE),
      tropeHits: callJson(architect, "lifeDirectionTropeHits", { ...DIRECTION, logline: "Ông giả nghèo để thử lòng con và mất trí nhớ." }),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-doctor",
    run: () => {
      const sections = {
      rubric: call<string>(doctor, "lifeDoctorRubricText"),
      prompt: callJson(doctor, DOCTOR_PROMPT_FN, { paras: ["Đoạn một.", "Đoạn hai."], bibleText: BIBLE_NOTE, referenceLesson: "Bản học thử" }),
      promptPlain: callJson(doctor, DOCTOR_PROMPT_FN, { paras: ["Đoạn một."] }),
      reasons: callLines(doctor, "doctorReasons", ["dung-yen-15-phut"], [{ location: "đoạn 1", problem: "vấn đề", severity: "major", fix: "sửa" }]),
      lint: callJson(doctor, "lifeDoctorLintIssues", clicheParagraphs()),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-outline-doctor",
    run: () => {
      const sections = {
      prompt: callJson(outlineDoctor, "lifeOutlineDoctorPrompt", { bibleText: BIBLE_NOTE, story: ARCHITECT_INPUT }),
      tasks: callLines(outlineDoctor, "listOutlineRevisionTasks", { findings: [{ severity: "critical", location: "hồi 1", problem: "vấn đề", fix: "sửa" }], disqualifiers: ["ket-bai-giang"] }),
      revision: callJson(outlineDoctor, "lifeOutlineRevisionPrompt", { bible: BIBLE, story: ARCHITECT_INPUT, verdict: { findings: [{ severity: "major", location: "hồi 2", problem: "vấn đề", fix: "sửa" }], disqualifiers: [] } }),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-revision",
    run: () => {
      const sections = {
      prompt: callJson(revision, REVISION_PROMPT_FN, { text: "Đoạn một.\n\nĐoạn hai.", notes: {}, storyBibleText: BIBLE_NOTE, rules: ["luật một", "luật hai"] }, ["việc một", "việc hai"]),
      promptNoBible: callJson(revision, REVISION_PROMPT_FN, { text: "Đoạn một.", notes: {}, rules: [] }, ["việc"]),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-teaser-lexicon",
    run: () => {
      const sections = {
      conflict: legacyLines(teaser, "LIFE_CONFLICT_TERMS", "lifeConflictTerms"),
      turn: legacyLines(teaser, "LIFE_TURN_TERMS", "lifeTurnTerms"),
      time: legacyLines(teaser, ...TIME_NAMES),
      cause: legacyLines(teaser, ...CAUSE_NAMES),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-teaser-issues",
    run: () => {
      const time = legacy<string[]>(teaser, ...TIME_NAMES);
      const cause = legacy<string[]>(teaser, ...CAUSE_NAMES);
      const bridge = `${time[0]} tôi đứng ở sân nhà ấy, ${cause[0]} chuyện của người mẹ chồng và con dâu nhé.`;
      const content = `${teaser.assembleLifeTeaser("Chị ấy đứng nhìn ngôi nhà và nghĩ về chuyện cũ. ".repeat(6), bridge, BODY)}`;

      const validTrailer = teaser.assembleLifeTeaser(RADIO_TRAILER, RADIO_TRANSITION, RADIO_BODY);
      const inventedNumbers = RADIO_TRAILER.replace("32 tuổi", "35 tuổi");
      const wrongName = RADIO_TRAILER.replace(/Lan/g, RADIO_OTHER_NAME);
      const missingQuestion = RADIO_TRAILER.replace("?", ".");
      const invalidNumbers = teaser.assembleLifeTeaser(inventedNumbers, RADIO_TRANSITION, RADIO_BODY);
      const invalidName = teaser.assembleLifeTeaser(wrongName, RADIO_TRANSITION, RADIO_BODY);
      const invalidQuestion = teaser.assembleLifeTeaser(missingQuestion, RADIO_TRANSITION, RADIO_BODY);

      const trailerSource = { channelName: RADIO_CHANNEL, promise: RADIO_PROMISE, protagonist: RADIO_PROTAGONIST_NAME };
      const sections = {
        hook: callLines(teaser, "hookIssues", QUIET_TEXT),
        body: callLines(teaser, "bodyEventIssues", QUIET_TEXT),
        bridgeShort: callLines(teaser, BRIDGE_ISSUES_FN, "Ngắn quá.", true, BODY_OPENING),
        bridgeBad: callLines(teaser, BRIDGE_ISSUES_FN, quotedBridge(), false, BODY_OPENING),
        bridgeOk: callLines(teaser, BRIDGE_ISSUES_FN, bridge, true, "sân nhà người"),
        trailerValid: callLines(teaser, TEASER_ISSUES_FN, { ...trailerSource, content: validTrailer }),
        trailerNumbers: callLines(teaser, TEASER_ISSUES_FN, { ...trailerSource, content: invalidNumbers }),
        trailerName: callLines(teaser, TEASER_ISSUES_FN, { ...trailerSource, content: invalidName, protagonist: RADIO_OTHER_NAME }),
        trailerQuestion: callLines(teaser, TEASER_ISSUES_FN, { ...trailerSource, content: invalidQuestion }),
        all: callLines(teaser, TEASER_ISSUES_FN, { content, promise: PROMISE }),
        short: callLines(teaser, TEASER_ISSUES_FN, { content: "Ngắn.\n\nCâu nối.\n\nThân.", promise: PROMISE }),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-teaser-step",
    run: () => {
      const sections = {
      prompt: callJson(teaserStep, TEASER_PROMPT_FN, { body: BODY, promise: PROMISE, channelName: RADIO_CHANNEL, narratorFirstPerson: true }),
      promptRetry: callJson(teaserStep, TEASER_PROMPT_FN, { body: BODY, promise: { ...PROMISE, roles: [] }, channelName: RADIO_CHANNEL, narratorFirstPerson: false, issues: ["lỗi một", "lỗi hai"] }),
      promptUnknown: callJson(teaserStep, TEASER_PROMPT_FN, { body: "Thân ngắn", promise: PROMISE, channelName: RADIO_CHANNEL, narratorFirstPerson: null }),
      schema: schemaJson(teaserStep, "lifeTeaserSchema"),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-rotation",
    run: () => {
      const outlines = previousOutlines();

      return joinGolden({
        block: call<string>(rotation, ROTATION_BLOCK_FN, outlines),
        blockEmpty: call<string>(rotation, ROTATION_BLOCK_FN, []),
        issues: callLines(rotation, "lifeOutlineDirectionIssues", [{ title: "Mới 1", outline: outlines[2] }, { title: "Mới 2", outline: "Người kể: tôi" }, { title: "Mới 3", outline: "Người kể: tôi\n- di chúc và lá thư" }, { title: "Mới 4", outline: "x" }], outlines),
      });
    },
  },

  {
    name: "life-director-audience",
    run: () => {
      const results = Array.from({ length: VIDEO_COUNT }, (_, index) => ({ title: `Truyện ${index}`, views: BASE_VIEWS * (index + 1), publishedAt: new Date(Date.UTC(FIXED_YEAR, NOVEMBER, 1 + index)) }));

      const sections = {
        director: callJson(director, "lifeDirectorPrompt", "Câu một. Câu hai. Câu ba.", "Mẹ già", TARGET_SCENES),
        audience: call<string>(audience, AUDIENCE_BLOCK_FN, results, SNAPSHOT_DATE),
        audienceEmpty: call<string>(audience, AUDIENCE_BLOCK_FN, results.slice(0, 2), SNAPSHOT_DATE),
      };

      return joinGolden(sections);
    },
  },

  {
    name: "life-reference",
    run: () => {
      const climax = climaxItems().map(item => item.label);
      const groups = groupItems().map(item => item.label);
      const analyses = Array.from({ length: ANALYSIS_COUNT }, (_, index) => ({
        hookType: index % FIXED_ESCALATIONS.length ? "Móc A" : "Móc B", hookNote: "ghi chú", climaxMechanism: climax[index % CLIMAX_CYCLE], endingStyle: "Kết A", narrativeVoice: "Ngôi A",
        themeGroup: groups[index % FIXED_ESCALATIONS.length], mainConflictMinute: index % MISSING_CONFLICT_EVERY === 0 ? null : index, escalationMinutes: [...FIXED_ESCALATIONS, index], dialoguePercent: BASE_DIALOGUE_PERCENT + index,
      }));

      return joinGolden({
        lesson: call<string>(referenceLesson, "buildLifeReferenceLesson", analyses),
        frequencies: callJson(referenceLesson, "referenceFrequencies", analyses),
        schema: schemaJson(reference, "lifeReferenceAnalysisSchema"),
      });
    },
  },
];
