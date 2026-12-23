// Thể loại "Chuyện đời" (kênh Chuyện Đời Lắng Đọng): mỗi chương là MỘT câu chuyện độc lập trọn vẹn ~1 tiếng (~11.000 từ) cho khán giả
// chủ yếu là phụ nữ 25–45 (số 28 ngày: nữ 25–34 đứng đầu) và cả người lớn tuổi — gia đình, hôn nhân, tình cha mẹ, nhân quả. Khác hẳn tiên hiệp: không bàn tay vàng, không cảnh giới, không cliffhanger.
// Mọi nhánh "nếu là chuyện đời" trong prompt viết/meta/ảnh đọc từ file này.
import { LIFE_WORDS_PER_MINUTE } from "./constants/listen-speed.constant";
import { listenMinutes } from "./listen-minutes";
import { LIFE_TTS_VOICE, LIFE_TTS_VOICE_FEMALE } from "./constants/life-voice.constant";
import type { Chapter, Series } from "@/db/schema";
import type { OpeningCheck } from "./editor";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList, promptText } from "@/lib/prompts/store";
import { lifeAntiTemplateRule, lifeNarratorRoleRule, lifeAvoidBlock, type LifeAvoid } from "./life-anti-template";
import {
  lifeActLines, lifeActs, lifeClimaxMechanisms, lifeConflictFields, lifeContentGroups, lifeDirectionBrief, LIFE_RELIC_MAX_SHARE, lifeStyleCompact, lifeStyleMaster, lifeWriterDirection,
} from "./life-direction";
import { CLIMAX_LINE_LABEL, GROUP_LINE_LABEL, lifeRotationBlock } from "./life-rotation";
import { LIFE_PROMISE_LINE_LABEL, LIFE_THUMB_LINE_LABEL, lifePromiseBlock, lifePromiseOf } from "./life-promise";
import { lifeElderProfileBlock, lifeElderRule } from "./life-elder";
import { lifeTitleRule } from "./life-title";
import { lifeThumbPromptB, lifeThumbTextRule } from "./life-thumb";
import { lifeStoryNameOf } from "./life-story-name";
import { currentLifeBible } from "./life-bible";
import { lifeRivalBodySamples, lifeRivalOpeningBlock } from "./life-rival-opening";
import { LIFE_SCENE_CRITIC_RULE, LIFE_SCENE_OUTLINE_RULE } from "./constants/life-opening.constant";
import { withoutTimeJumpCue } from "./life-time-jump";

export { lifeActs, lifeTitleRule, lifeThumbTextRule };

export const LIFE_GENRE = "Chuyện đời";
export const isLifeStory = (s: Pick<Series, "genre"> | null | undefined) => s?.genre === LIFE_GENRE;

/**
 * Chủ kênh 23/12/2026 chốt ~17.000 từ (vừa 90 phút ở ~3,07 từ/giây), thay mức 25.000 từ của 16/12/2026.
 * Một truyện liền mạch, không chia chương.
 */
export const LIFE_TARGET_WORDS = 17000;
/** Mục tiêu của truyện đã viết hoặc đang viết dở trước quyết định 23/12/2026. */
export const LIFE_LEGACY_TARGET_WORDS = 25000;
/** Truyện đã viết dài hơn mức giữa hai mục tiêu thì viết lại theo mục tiêu cũ. */
export const lifeRewriteTargetWords = (writtenWords: number) =>
  writtenWords > (LIFE_TARGET_WORDS + LIFE_LEGACY_TARGET_WORDS) / 2 ? LIFE_LEGACY_TARGET_WORDS : LIFE_TARGET_WORDS;
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- giữ chữ ký cũ cho nơi gọi (meta.lengthVariant)
export const lifeLengthVariant = (_chapterNumber: number): 60 | 90 => 60;
export const LIFE_TURNS_TARGET = 16;

/**
 * Số phút nghe ước tính để ghi vào prompt (~177 từ/phút).
 * @param words - số từ
 * @returns số phút, làm tròn 5
 */
export const lifeMinutes = (words: number) => listenMinutes(words, LIFE_WORDS_PER_MINUTE);
/** Mỗi lượt gọi AI viết ~2.750 từ (lượt dài hơn AI hay tóm tắt, lặp, kết sớm): truyện 17.000 từ ≈ 6–7 lượt. */
export const LIFE_PART_WORDS = 2750;

/**
 * Kiểu kết — xoay vòng (lệch nhịp với kiểu mở); `lifeEndingCtaRule` cho phép CTA nếu gắn với tình huống riêng của truyện.
 */
export function lifeEndings(): string[] {
  return promptList(LifePromptKey.Endings);
}

/** Luật CTA cuối truyện, nối sau kiểu kết: không bắt buộc, nếu có thì riêng của truyện này. */
export function lifeEndingCtaRule(): string {
  return promptText(LifePromptKey.EndingCtaRule);
}

/** Kiểu kết của truyện số `n` (xoay vòng) kèm luật CTA. */
export function lifeEnding(n: number): string {
  const endings = lifeEndings();
  const index = (((n + 1) % endings.length) + endings.length) % endings.length;

  const ending = `${endings[index]} ${lifeEndingCtaRule()}`;

  return ending;
}

/** Hệ số trên LIFE_PART_WORDS: phần còn thiếu không quá ngần này lượt thì lượt viết tiếp là lượt kết. */
const LIFE_FINAL_PART_MARGIN = 1.4;
/** Lượt viết tiếp này là lượt CUỐI (viết nốt tới KẾT) khi phần còn thiếu vừa một lượt dài — viết xong là truyện đã kết. */
export const lifeIsFinalPart = (written: number, target = LIFE_TARGET_WORDS) => target - written <= Math.round(LIFE_PART_WORDS * LIFE_FINAL_PART_MARGIN);

/** Cửa sổ Editor đọc để chấm lời tự giới thiệu và xung đột ở đầu thân truyện. */
export const LIFE_OPENING_WORDS = 450;
/** Luật phần mở đầu THÂN truyện chuyện đời (biên tập viên AI chấm ~450 từ đầu, lint máy kiểm biến cố trong 1300 ký tự đầu). */
export function lifeOpeningRules(): string[] {
  return promptList(LifePromptKey.OpeningRules);
}

/**
 * Luật Critic chấm CẢ kịch bản chuyện đời (~17.000 từ): luật mở đầu chỉ áp cho ~450 từ đầu, cộng luật thân truyện
 * — trước đây Critic chỉ có luật mở đầu nên đoạn giữa lê thê, lặp ý, kết hụt không bị bắt.
 */
export function lifeScriptRules(elderAudience = true): string[] {
  const openingWords = String(LIFE_OPENING_WORDS);
  const turns = String(LIFE_TURNS_TARGET);
  const openingRules = lifeOpeningRules().map((rule) => promptText(LifePromptKey.ScriptRuleOpening, { openingWords, rule }));
  const bodyRule = promptText(LifePromptKey.ScriptRuleBody, { turns });

  const elderRules = elderAudience ? [lifeElderRule()] : [];

  return [...openingRules, LIFE_SCENE_CRITIC_RULE, bodyRule, promptText(LifePromptKey.ScriptRuleEnding), promptText(LifePromptKey.ScriptRuleNarrator), ...elderRules];
}

/** Biên tập viên AI cho chuyện đời: chấm 450 từ đầu theo luật mở đầu. */
export function lifeOpeningCheck(elderAudience = true): OpeningCheck {
  const openingCheck: OpeningCheck = {
    rules: [...lifeOpeningRules(), LIFE_SCENE_CRITIC_RULE, ...(elderAudience ? [lifeElderRule()] : [])],
    openingWords: LIFE_OPENING_WORDS,
    revisionStyle: lifeStyleMaster(),
    editor: withoutTimeJumpCue(promptText(LifePromptKey.OpeningEditor)),
  };

  return openingCheck;
}

/**
 * Yêu cầu viết của kênh — GỌN có chủ đích (8/12/2026): bộ ~20 luật công thức giữ chân làm văn gồng; model viết (Gemini Neon)
 * tự kể hay khi chỉ có dàn ý + vài yêu cầu cốt lõi. Đừng nhồi lại luật nhịp từng giây ở đây.
 */
export function lifePacing(targetWords: number): string[] {
  const perScene = String(Math.round(targetWords / LIFE_TURNS_TARGET));

  const scene = promptText(LifePromptKey.PacingScene, { perScene });
  const ending = promptText(LifePromptKey.PacingEnding);
  const subscribe = promptText(LifePromptKey.PacingSubscribe);

  const openingRule = lifeOpeningRules()[0];

  return [openingRule, scene, ending, subscribe];
}

/** Channel settings and audience mode used to construct a Writer request. */
export interface LifeWriterContext {
  /** Channel writing style, or empty for the existing default voice. */
  style: Series["style"];
  /** Body length selected for this request. */
  targetWords: Series["targetWords"];
  /** False keeps the legacy source contract during regrading. */
  elderAudience?: boolean;
}

/** System prompt Writer chuyện đời: luật định hướng, nhịp, văn phong và giọng kênh. */
export function lifeWriterSystem(s: LifeWriterContext): string {
  const elderAudience = s.elderAudience ?? true;
  const direction = lifeWriterDirection();
  const pacing = lifePacing(s.targetWords).join("\n- ");
  const styleCompact = lifeStyleCompact();
  const voice = s.style || lifeStyle();

  const bodySample = lifeRivalBodySamples();
  const system = promptText(LifePromptKey.WriterSystem, { direction, pacing, styleCompact, voice, bodySample });

  if (!elderAudience) {
    return system;
  }

  const elderSystem = `${system}\n\n${lifeElderRule()}`;

  return elderSystem;
}

/** Khối hồ sơ truyện trong prompt Writer: dữ kiện đã chốt cho truyện này, không phải thêm luật viết. */
function lifeBibleBlock(bibleText: string): string {
  return promptText(LifePromptKey.BibleBlock, { bibleText });
}

/**
 * Prompt viết truyện đời (lượt đầu = HỒI 1). `avoid`: đồ vật + câu mở đầu các truyện gần đây (service đọc DB) — có thì thêm khối "KHÔNG DÙNG LẠI".
 * `bibleText`: hồ sơ truyện đã dựng thành chữ (`lifeBibleText`) — có thì thêm khối "HỒ SƠ TRUYỆN" và Writer đi theo 5 hồi trong hồ sơ; không có thì prompt như cũ.
 * Thuần: cùng đầu vào cho cùng prompt.
 */
export function lifeChapterPrompt(s: Series, chapter: Chapter, avoid?: LifeAvoid, bibleText?: string) {
  const system = lifeWriterSystem({ ...s, elderAudience: Boolean(chapter.elderProfile) });
  const base = promptText(LifePromptKey.ChapterPrompt, chapterVars(s, chapter, avoid, bibleText));
  const profile = chapter.elderProfile ? lifeElderProfileBlock(chapter.elderProfile) : "";
  const prompt = [base, profile].filter(Boolean).join("\n\n");

  return { system, prompt };
}

/** Biến của prompt viết truyện: kênh, cốt truyện, lời hứa, hồ sơ, kiểu kết, luật chống rập khuôn, độ dài và các hồi. */
function chapterVars(s: Series, chapter: Chapter, avoid: LifeAvoid | undefined, bibleText: string | undefined): Record<string, string> {
  const avoidBlock = lifeAvoidBlock(avoid);
  const bibleSection = bibleText ? `\n${lifeBibleBlock(bibleText)}\n` : "";
  const avoidSection = avoidBlock ? `\n${avoidBlock}` : "";
  const planKey = bibleText ? LifePromptKey.BiblePlanLine : LifePromptKey.SelfPlanLine;
  const actLines = lifeActLines(s.targetWords).map((a) => `- ${a}`).join("\n");

  const vars = {
    ...channelVars(s),
    chapterTitle: chapter.title,
    outline: chapter.outline,
    promiseBlock: lifePromiseBlock(lifePromiseOf(chapter)),
    promiseRule: promptText(LifePromptKey.PromiseWriterRule),
    bibleSection,
    ending: lifeEnding(chapter.number),
    narratorRule: lifeNarratorRoleRule(),
    antiRule: lifeAntiTemplateRule(),
    avoidSection,
    targetWords: String(s.targetWords),
    minutes: String(lifeMinutes(s.targetWords)),
    partWords: String(LIFE_PART_WORDS),
    actLines,
    planLine: promptText(planKey),
    openingBlock: lifeRivalOpeningBlock(chapter.number, lifeStoryNameOf({ title: chapter.title, storyBible: currentLifeBible(chapter) })),
  };

  return vars;
}

/** Viết tiếp hồi kế: AI tự nhìn phần đã viết để đi tiếp hồi đang dở; lượt cuối (chốt theo số từ còn thiếu) viết nốt tới KẾT. */
export function lifeContinueTask(written: number, target = LIFE_TARGET_WORDS): string {
  const common = promptText(LifePromptKey.ContinueCommon);
  const writtenText = String(written);
  const targetText = String(target);
  if (lifeIsFinalPart(written, target)) {
    const remaining = String(Math.max(target - written, LIFE_PART_WORDS));
    const acts = lifeActs();

    return promptText(LifePromptKey.ContinueFinal, { written: writtenText, target: targetText, remaining, lastAct: acts[acts.length - 1], common });
  }

  return promptText(LifePromptKey.ContinueMiddle, { written: writtenText, target: targetText, partWords: String(LIFE_PART_WORDS), common });
}

/** Tín hiệu đưa vào prompt nghĩ đề tài: truyện cần tránh lặp + khối số liệu khán giả (`lifeAudienceBlock`). */
export type LifeOutlineSignals = { avoid?: LifeAvoid; audience?: string };

/** Truyện đã có của series; `outline` (nếu có) để đọc cơ chế cao trào và nhóm nội dung đã dùng. */
export type LifePreviousStory = Pick<Chapter, "number" | "title"> & Partial<Pick<Chapter, "outline">>;

/** Dấu ngăn các lựa chọn trong khuôn dòng dàn ý của prompt. */
const CHOICE_SEPARATOR = " | ";

/** Các cơ chế cao trào hợp lệ, nối thành lựa chọn trong khuôn dòng dàn ý. */
function climaxChoices(): string {
  const labels = lifeClimaxMechanisms().map((m) => m.label);

  return labels.join(CHOICE_SEPARATOR);
}

/** Các nhóm nội dung hợp lệ, nối thành lựa chọn trong khuôn dòng dàn ý. */
function groupChoices(): string {
  const labels = lifeContentGroups().map((g) => g.label);

  return labels.join(CHOICE_SEPARATOR);
}

/** Các dòng 7 điều về người gây xung đột trong khuôn dàn ý. */
function conflictLines(): string {
  const lines = lifeConflictFields().map((f) => `"${f.label}: <${f.hint}>"`);

  return lines.join(", ");
}

const LEGACY_OUTLINE_LENGTH = /~\s*2 giờ \(~\s*25\.000 từ\)/u;

const OUTLINE_LENGTH = "~90 phút (~17.000 từ)";

/** Hết cốt truyện đã lên sẵn: nghĩ thêm truyện mới theo định hướng LIFE_DIRECTION_BRIEF, luân phiên cơ chế/nhóm so với các truyện gần nhất. */
export function lifeOutlinePrompt(s: Series, previous: LifePreviousStory[], count: number, { avoid, audience = "" }: LifeOutlineSignals = {}) {
  const system = lifeWriterSystem({ ...s, targetWords: LIFE_TARGET_WORDS });
  const base = promptText(LifePromptKey.OutlinePrompt, outlineVars({ s, previous, count, avoid, audience }));
  const prompt = `${base.replace(LEGACY_OUTLINE_LENGTH, OUTLINE_LENGTH)}\n\n${LIFE_SCENE_OUTLINE_RULE}`;

  return { system, prompt };
}

/** Đầu vào dựng biến cho prompt dàn ý. */
type OutlineVarsInput = {
  /** Series đang nghĩ truyện mới. */
  s: Series;
  /** Truyện đã có của series. */
  previous: LifePreviousStory[];
  /** Số truyện cần nghĩ. */
  count: number;
  /** Đồ vật/câu mở đầu cần tránh lặp. */
  avoid: LifeAvoid | undefined;
  /** Khối số liệu khán giả (có thể rỗng). */
  audience: string;
};

/** Số ký tự đầu của định hướng kênh đưa vào prompt. */
const CHANNEL_BIBLE_CHARS = 2000;

/** Biến tên kênh và định hướng kênh dùng chung cho prompt viết/dàn ý. */
function channelVars(s: Series): Record<string, string> {
  const vars = { channelTitle: s.title, channelBible: s.bible.slice(0, CHANNEL_BIBLE_CHARS) };

  return vars;
}

/** Biến khuôn dòng dàn ý: nhãn dòng, lựa chọn hợp lệ và gợi ý chữ thumbnail. */
function outlineLineVars(): Record<string, string> {
  const vars = {
    conflictLines: conflictLines(),
    climaxLabel: CLIMAX_LINE_LABEL,
    climaxChoices: climaxChoices(),
    groupLabel: GROUP_LINE_LABEL,
    groupChoices: groupChoices(),
    promiseLabel: LIFE_PROMISE_LINE_LABEL,
    thumbLabel: LIFE_THUMB_LINE_LABEL,
    thumbHint: promptText(LifePromptKey.ThumbLineHint),
  };

  return vars;
}

/** Biến của prompt dàn ý: kênh, định hướng, truyện đã có, tránh lặp, luân phiên, khuôn dòng dàn ý. */
function outlineVars({ s, previous, count, avoid, audience }: OutlineVarsInput): Record<string, string> {
  const startAt = (previous.at(-1)?.number ?? 0) + 1;
  const avoidBlock = lifeAvoidBlock(avoid);
  const previousOutlines = previous.flatMap((c) => (c.outline ? [c.outline] : []));
  const previousList = previous.map((c) => `- ${c.title}`).join("\n") || "(chưa có)";
  const relicMax = Math.floor(count * LIFE_RELIC_MAX_SHARE);
  const endAt = startAt + count - 1;

  const vars = {
    ...channelVars(s),
    directionBrief: lifeDirectionBrief(),
    previousList,
    avoidSection: avoidBlock ? `\n${avoidBlock}\n` : "",
    rotationBlock: lifeRotationBlock(previousOutlines),
    audienceSection: audience ? `\n${audience}\n` : "",
    antiRule: lifeAntiTemplateRule(),
    count: String(count),
    startAt: String(startAt),
    endAt: String(endAt),
    relicMax: String(relicMax),
    titleRule: lifeTitleRule(true),
    narratorRule: lifeNarratorRoleRule(),
    ...outlineLineVars(),
  };

  return vars;
}

/** Giọng văn mặc định của kênh chuyện đời (khi series chưa đặt style riêng). */
export function lifeStyle(): string {
  return promptText(LifePromptKey.VoiceStyleLine);
}

/** Mô tả giọng đọc cho series chuyện đời. */
export function lifeVoiceStyle(): string {
  return promptText(LifePromptKey.TtsVoiceStyle);
}
export { LIFE_TTS_VOICE, LIFE_TTS_VOICE_FEMALE };

/** Cờ regex khi đếm cụm trong thân truyện: toàn cục, không phân biệt hoa thường. */
const VOICE_BODY_FLAGS = "gi";

/** Regex khớp một trong các cụm của khoá (nối bằng `|`). */
function voiceCuePattern(key: LifePromptKey, flags?: string): RegExp {
  const cues = promptList(key);

  const pattern = new RegExp(cues.join("|"), flags);

  return pattern;
}

/** Số lần regex toàn cục khớp trong văn bản. */
function countMatches(content: string, pattern: RegExp): number {
  const matches = content.match(pattern) ?? [];

  return matches.length;
}

/**
 * Truyện kể ngôi "tôi": đoán giới tính người kể từ cách gọi bạn đời ("chồng tôi" → nữ, "vợ tôi" → nam).
 * Khi bằng chứng ngang nhau, dùng giọng mặc định của bộ truyện.
 */
export function lifeVoice(content: string, title = "", seriesVoice = LIFE_TTS_VOICE): string {
  const t = title.normalize("NFC").toLowerCase();
  const femaleTitle = voiceCuePattern(LifePromptKey.FemaleTitleCues).test(t);
  const maleTitle = voiceCuePattern(LifePromptKey.MaleTitleCues).test(t);
  if (femaleTitle !== maleTitle) return femaleTitle ? LIFE_TTS_VOICE_FEMALE : LIFE_TTS_VOICE;

  const female = countMatches(content, voiceCuePattern(LifePromptKey.FemaleBodyCues, VOICE_BODY_FLAGS));
  const male = countMatches(content, voiceCuePattern(LifePromptKey.MaleBodyCues, VOICE_BODY_FLAGS));

  if (female === male) {
    console.warn("Chưa xác định được giới của người kể, dùng giọng mặc định của bộ truyện.");
    return seriesVoice;
  }

  return female > male ? LIFE_TTS_VOICE_FEMALE : LIFE_TTS_VOICE;
}
/**
 * Giọng người kể chuyện đời (speech_metadata.style — không bị đọc thành tiếng). KHÔNG "slowly": bản #66 bị đọc
 * ~150 âm tiết/phút nghe lê thê; cảm xúc nằm ở độ ấm/nghẹn, không ở tốc độ.
 */
export function lifeNarratorStyle(): string {
  return promptText(LifePromptKey.NarratorStyle);
}

/** Tăng nhẹ tốc độ (giữ cao độ) — đo #66: ~150 âm tiết/phút ở tốc độ gốc, ×1,1 ≈ 165–170, vẫn chậm rãi kể chuyện. */
export const LIFE_TEMPO = 1.1;

/** Định hướng kênh chuyện đời (ghi vào bible của series mới). */
export function lifeBible(): string {
  return promptText(LifePromptKey.SeriesBible);
}

/** Tiền đề kênh chuyện đời (ghi vào premise của series mới). */
export function lifePremise(): string {
  return promptText(LifePromptKey.SeriesPremise);
}

/** Một truyện thử nghiệm đầu tiên: tiêu đề, cảm xúc chính, cốt truyện (lấy từ kho prompt). */
export type LifePilotStory = {
  /** Tiêu đề video. */
  title: string;
  /** Cảm xúc chính của truyện. */
  emotion: string;
  /** Cốt truyện tóm tắt. */
  plot: string;
};

/** 10 truyện thử nghiệm đầu tiên (chủ kênh lên kế hoạch 17/11/2026) — thứ tự đăng = thứ tự ở đây, truyện 1 làm trước. */
export function lifePilot(): LifePilotStory[] {
  const titles = promptList(LifePromptKey.PilotTitles);
  const emotions = promptList(LifePromptKey.PilotEmotions);
  const plots = promptList(LifePromptKey.PilotPlots);

  return titles.map((title, index) => ({ title, emotion: emotions[index], plot: plots[index] }));
}

/** Dàn ý khuôn của một truyện thử nghiệm đầu tiên. */
export function pilotOutline(p: LifePilotStory): string {
  return promptText(LifePromptKey.PilotOutline, { plot: p.plot, emotion: p.emotion });
}

// ── Ảnh / meta cho render ──────────────────────────────────────────────────────────────────────────────

/** Ảnh minh hoạ: điện ảnh chân thực, người Việt trung niên, ánh sáng ấm — khác hẳn donghua tiên hiệp. */
export function lifeArtStyle(): string {
  return promptText(LifePromptKey.ArtStyle);
}

/** System prompt meta YouTube cho kênh chuyện đời. */
export function lifeMetaSystem(): string {
  return promptText(LifePromptKey.MetaSystem);
}

/** Prompt thumbnail mặc định của chuyện đời. */
export function lifeThumbPrompt(): string {
  return lifeThumbPromptB();
}

/** Luật trang phục trong ảnh chuyện đời. */
export function lifeLookRule(): string {
  return promptText(LifePromptKey.LookRule);
}

/** System prompt viết prompt ảnh cho truyện chuyện đời. */
export function lifeScenesSystem(): string {
  return promptText(LifePromptKey.ScenesSystem);
}

/** Ít ảnh hơn tiên hiệp: chuyện đời ít hành động. Truyện ~96 phút: 1 ảnh ~75 giây ≈ 77 ảnh (ảnh GPT có hạn lượt — đã vẽ thì cache). */
export const LIFE_IMAGE_SECONDS = 75;
export const LIFE_MAX_IMAGES = 80;

/** Từ khóa gốc nghiên cứu vidIQ. */
export function lifeSeeds(): string[] {
  return promptList(LifePromptKey.Seeds);
}
