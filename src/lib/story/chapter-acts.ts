import { ACT_LABEL_MAX_CHARS } from "./constants/chapter-page.constant";
import {
  OUTLINE_ACT_HEADING,
  OUTLINE_BEAT_PREFIX,
  OUTLINE_FACT_LINE,
  OUTLINE_LABEL_MAX_CHARS,
  OUTLINE_PROMISE_LABEL,
} from "./constants/chapter-acts.constant";
import { ChapterActState } from "./enums/ChapterActState.enum";
import { LIFE_ACT_SHARES, lifeActOfPercent, lifeActWords } from "./life-direction";
import { splitLifeRevisionSegments } from "./life-doctor-act-revision";

/** Số hồi của một truyện chuyện đời. */
const ACT_COUNT = LIFE_ACT_SHARES.length;

/** Nhịp chiếm nửa đầu ô của nó: vị trí tâm = (thứ tự + 0,5) / số nhịp. */
const BEAT_CENTER_OFFSET = 0.5;

/** Đổi tỷ lệ 0-1 sang phần trăm. */
const PERCENT = 100;

/** Một dòng "Nhãn: giá trị" của dàn ý. */
export interface OutlineFact {
  /** Nhãn, vd "Lời hứa". */
  label: string;
  /** Giá trị sau dấu hai chấm. */
  value: string;
}

/** Một nhịp của dàn ý. */
export interface OutlineBeat {
  /** Nội dung nhịp, bỏ gạch đầu dòng. */
  text: string;
  /** Hồi theo tiêu đề "Hồi n" đứng trước nhịp, null khi dàn ý không có tiêu đề. */
  act: number | null;
}

/** Dàn ý đã tách thành facts và nhịp. */
export interface OutlineParts {
  /** Các dòng "Nhãn: giá trị", Lời hứa đứng đầu. */
  facts: OutlineFact[];
  /** Các nhịp theo thứ tự trong dàn ý. */
  beats: OutlineBeat[];
}

/** Kế hoạch một hồi trong hồ sơ truyện. */
export interface BibleActPlan {
  /** Số hồi, đếm từ 1. */
  act: number;
  /** Các nhịp của hồi. */
  events: readonly string[];
}

/** Các nhịp của một hồi. */
export interface ActBeats {
  /** Số hồi, đếm từ 1. */
  act: number;
  /** Nhịp thuộc hồi, theo thứ tự. */
  beats: string[];
}

/** Số từ đã viết và mục tiêu của một hồi. */
export interface ActWordProgress {
  /** Số hồi, đếm từ 1. */
  act: number;
  /** Số từ đã viết trong hồi. */
  written: number;
  /** Số từ mục tiêu của hồi. */
  target: number;
}

/** Đầu vào tính số từ theo hồi. */
export interface ActWordInput {
  /** Các đoạn của chương, dùng khi chương đã xong. */
  paragraphs: readonly string[];
  /** Số từ bản nháp đang viết, dùng khi chương chưa xong. */
  writtenWords: number;
  /** Số từ mục tiêu cả truyện. */
  targetWords: number;
  /** Chương đã viết xong, chia theo vị trí đoạn. */
  finished: boolean;
}

/** Đầu vào tính trạng thái từng hồi. */
export interface ActStateInput {
  /** Số từ từng hồi. */
  progress: readonly ActWordProgress[];
  /** AI đang viết chương. */
  writing: boolean;
  /** Hồi Doctor chấm yếu nhất, null khi chưa biết. */
  weakestAct: number | null;
}

/** Điểm đầu một hồi trong danh sách đoạn. */
export interface ParagraphActStart {
  /** Chỉ số đoạn, đếm từ 0. */
  paragraphIndex: number;
  /** Số hồi bắt đầu ở đoạn đó. */
  act: number;
}

/** Một dòng dàn ý đã phân loại; đúng một trường có giá trị, dòng không nhận ra thì cả ba đều vắng. */
interface OutlineLine {
  /** Số hồi 1-5 khi dòng là tiêu đề "Hồi n". */
  heading?: number;
  /** Nội dung nhịp khi dòng bắt đầu bằng gạch đầu dòng. */
  beat?: string;
  /** Fact khi dòng có dạng "Nhãn: giá trị". */
  fact?: OutlineFact;
}

/**
 * Phân loại một dòng dàn ý.
 * @param rawLine - Dòng dàn ý chưa cắt khoảng trắng.
 * @returns Tiêu đề hồi, nhịp, fact, hoặc đối tượng rỗng khi không nhận ra.
 */
function classifyOutlineLine(rawLine: string): OutlineLine {
  const line = rawLine.trim();
  const headingMatch = OUTLINE_ACT_HEADING.exec(line);
  if (headingMatch) {
    const act = Number(headingMatch[1]);
    const inRange = act >= 1 && act <= ACT_COUNT;

    if (!inRange) {
      return {};
    }

    return { heading: act };
  }

  if (OUTLINE_BEAT_PREFIX.test(line)) {
    const beat = line.replace(OUTLINE_BEAT_PREFIX, "");

    return { beat };
  }

  const factMatch = OUTLINE_FACT_LINE.exec(line);
  const labelFits = factMatch !== null && factMatch[1].length <= OUTLINE_LABEL_MAX_CHARS;
  const hasValue = labelFits && factMatch[2].trim() !== "";

  if (!hasValue) {
    return {};
  }

  const fact: OutlineFact = { label: factMatch[1].trim(), value: factMatch[2].trim() };

  return { fact };
}

/**
 * Hồi của tiêu đề "Hồi n" gần nhất đứng trước dòng `index`.
 * @param lines - Các dòng dàn ý đã phân loại.
 * @param index - Vị trí dòng cần tra.
 * @returns Số hồi, hoặc null khi chưa có tiêu đề nào đứng trước.
 */
function headingBefore(lines: readonly OutlineLine[], index: number): number | null {
  const earlier = lines.slice(0, index);
  const headings = earlier.map((line) => line.heading).filter((act): act is number => act !== undefined);

  return headings.at(-1) ?? null;
}

/**
 * Đưa Lời hứa lên đầu danh sách facts, giữ nguyên thứ tự các dòng còn lại.
 * @param facts - Facts theo thứ tự trong dàn ý.
 * @returns Facts với Lời hứa đứng đầu.
 */
function promiseFirst(facts: OutlineFact[]): OutlineFact[] {
  const isPromise = (fact: OutlineFact): boolean => fact.label.normalize("NFC").toLowerCase() === OUTLINE_PROMISE_LABEL;
  const promises = facts.filter(isPromise);
  const others = facts.filter((fact) => !isPromise(fact));

  return [...promises, ...others];
}

/**
 * Tách dàn ý thành facts "Nhãn: giá trị" và các nhịp "- …".
 * @param outline - Dàn ý của chương.
 * @returns Facts (Lời hứa đầu) và nhịp kèm hồi theo tiêu đề.
 */
export function outlineParts(outline: string): OutlineParts {
  const lines = outline.split(/\r?\n/u).map(classifyOutlineLine);
  const facts = lines.flatMap((line) => (line.fact ? [line.fact] : []));
  const toBeat = (line: OutlineLine, index: number): OutlineBeat[] => {
    if (line.beat === undefined) {
      return [];
    }

    return [{ text: line.beat, act: headingBefore(lines, index) }];
  };
  const beats = lines.flatMap(toBeat);

  return { facts: promiseFirst(facts), beats };
}

/**
 * Tạo năm hồi rỗng.
 * @returns Danh sách hồi 1-5, mỗi hồi chưa có nhịp.
 */
function emptyActs(): ActBeats[] {
  return LIFE_ACT_SHARES.map((_share, index) => ({ act: index + 1, beats: [] }));
}

/**
 * Gom nhịp theo hồi trong hồ sơ truyện (mức ưu tiên 1).
 * @param plans - Kế hoạch các hồi trong hồ sơ.
 * @returns Năm hồi, hồi không có trong hồ sơ để trống.
 */
function groupByBible(plans: readonly BibleActPlan[]): ActBeats[] {
  const acts = emptyActs();
  for (const plan of plans) {
    const inRange = plan.act >= 1 && plan.act <= ACT_COUNT;
    if (inRange) {
      acts[plan.act - 1].beats.push(...plan.events);
    }
  }

  return acts;
}

/**
 * Gom nhịp theo tiêu đề "Hồi n" trong dàn ý (mức ưu tiên 2).
 * @param beats - Nhịp của dàn ý.
 * @returns Năm hồi; nhịp đứng trước tiêu đề đầu tiên vào hồi 1.
 */
function groupByHeading(beats: readonly OutlineBeat[]): ActBeats[] {
  const acts = emptyActs();
  for (const beat of beats) {
    const act = beat.act ?? 1;
    acts[act - 1].beats.push(beat.text);
  }

  return acts;
}

/**
 * Gom nhịp theo tỷ lệ tích luỹ LIFE_ACT_SHARES (mức ưu tiên 3), theo vị trí tâm của nhịp.
 * @param beats - Nhịp của dàn ý.
 * @returns Năm hồi giữ nguyên thứ tự nhịp.
 */
function groupByShare(beats: readonly OutlineBeat[]): ActBeats[] {
  const acts = emptyActs();
  for (const [index, beat] of beats.entries()) {
    const center = ((index + BEAT_CENTER_OFFSET) / beats.length) * PERCENT;
    const act = lifeActOfPercent(center);
    acts[act - 1].beats.push(beat.text);
  }

  return acts;
}

/**
 * Gom nhịp vào 5 hồi: hồ sơ truyện, rồi tiêu đề "Hồi n" trong dàn ý, rồi tỷ lệ tích luỹ.
 * @param beats - Nhịp của dàn ý.
 * @param bibleActs - Kế hoạch các hồi của hồ sơ hiện hành, null khi không có.
 * @returns Đúng 5 hồi, mỗi hồi kèm danh sách nhịp.
 */
export function groupBeatsIntoActs(beats: readonly OutlineBeat[], bibleActs: readonly BibleActPlan[] | null): ActBeats[] {
  const bibleGroups = groupByBible(bibleActs ?? []);
  const bibleHasEvents = bibleGroups.some((group) => group.beats.length > 0);
  if (bibleHasEvents) {
    return bibleGroups;
  }

  const hasHeadings = beats.some((beat) => beat.act !== null);
  if (hasHeadings) {
    return groupByHeading(beats);
  }

  return groupByShare(beats);
}

/**
 * Cộng số từ các đoạn theo hồi bằng cách chia như Script Doctor.
 * @param paragraphs - Các đoạn của chương.
 * @returns Số từ của hồi 1-5.
 */
function wordsByAct(paragraphs: readonly string[]): number[] {
  const totals = LIFE_ACT_SHARES.map(() => 0);
  for (const segment of splitLifeRevisionSegments(paragraphs)) {
    totals[segment.act - 1] += segment.words;
  }

  return totals;
}

/**
 * Lấp dần số từ đang viết vào các hồi theo mục tiêu, phần dư dồn vào hồi cuối.
 * @param writtenWords - Số từ bản nháp hiện tại.
 * @param targets - Mục tiêu từng hồi.
 * @returns Số từ từng hồi, tổng bằng `writtenWords`.
 */
function fillByTarget(writtenWords: number, targets: readonly number[]): number[] {
  let remaining = writtenWords;
  const lastIndex = targets.length - 1;

  const takeFor = (target: number, index: number): number => {
    const take = index === lastIndex ? remaining : Math.min(remaining, target);
    remaining -= take;

    return take;
  };

  return targets.map(takeFor);
}

/**
 * Số từ đã viết và mục tiêu của từng hồi; tổng số từ các hồi bằng tổng số từ của chương.
 * @param wordInput - Đoạn đã viết, số từ đang viết, mục tiêu và cờ chương xong.
 * @returns Năm mục theo hồi.
 */
export function actWordProgress(wordInput: ActWordInput): ActWordProgress[] {
  const targets = lifeActWords(wordInput.targetWords);
  const written = wordInput.finished ? wordsByAct(wordInput.paragraphs) : fillByTarget(Math.max(0, wordInput.writtenWords), targets);

  return targets.map((target, index) => ({ act: index + 1, written: written[index], target }));
}

/**
 * Hồi Doctor chấm yếu nhất nếu hợp lệ.
 * @param weakestAct - Giá trị đọc từ output Doctor.
 * @returns Số hồi 1-5, hoặc null khi thiếu hoặc ngoài khoảng.
 */
function validWeakestAct(weakestAct: number | null): number | null {
  const isValid = weakestAct !== null && Number.isInteger(weakestAct) && weakestAct >= 1 && weakestAct <= ACT_COUNT;

  return isValid ? weakestAct : null;
}

/**
 * Trạng thái từng hồi khi AI đang viết: hồi đã đủ chỉ tiêu xong, hồi đang lấp là Writing.
 * @param progress - Số từ từng hồi.
 * @returns Trạng thái năm hồi.
 */
function writingStates(progress: readonly ActWordProgress[]): ChapterActState[] {
  const firstOpen = progress.findIndex((entry) => entry.written < entry.target);
  const current = firstOpen === -1 ? progress.length - 1 : firstOpen;

  const stateAt = (_entry: ActWordProgress, index: number): ChapterActState => {
    if (index < current) {
      return ChapterActState.Done;
    }

    return index === current ? ChapterActState.Writing : ChapterActState.Pending;
  };

  return progress.map(stateAt);
}

/**
 * Trạng thái từng hồi: Done, Writing, Pending hoặc Weak.
 * @param stateInput - Số từ từng hồi, cờ đang viết và hồi yếu nhất.
 * @returns Trạng thái năm hồi theo thứ tự.
 */
export function actStates(stateInput: ActStateInput): ChapterActState[] {
  if (stateInput.writing) {
    return writingStates(stateInput.progress);
  }

  const weakest = validWeakestAct(stateInput.weakestAct);

  const stateOf = (entry: ActWordProgress): ChapterActState => {
    if (entry.written <= 0) {
      return ChapterActState.Pending;
    }

    return entry.act === weakest ? ChapterActState.Weak : ChapterActState.Done;
  };

  return stateInput.progress.map(stateOf);
}

/**
 * Đoạn mở đầu mỗi hồi của chương đã viết xong, dùng để chèn nhãn "Hồi n".
 * @param paragraphs - Các đoạn của chương.
 * @returns Điểm đầu của các hồi có đoạn, theo thứ tự đoạn.
 */
export function paragraphActStarts(paragraphs: readonly string[]): ParagraphActStart[] {
  const segments = splitLifeRevisionSegments(paragraphs);
  const firstParts = segments.filter((segment) => segment.part === 1);

  return firstParts.map((segment) => ({ paragraphIndex: segment.startPara, act: segment.act }));
}


/**
 * Hồi AI đang lấp: hồi đầu tiên chưa đủ chỉ tiêu, hồi cuối khi đã đủ cả năm.
 * @param progress - Số từ từng hồi.
 * @returns Số hồi đang viết, đếm từ 1.
 */
export function activeActNumber(progress: readonly ActWordProgress[]): number {
  const firstOpen = progress.findIndex((entry) => entry.written < entry.target);
  const index = firstOpen === -1 ? progress.length - 1 : firstOpen;

  return index + 1;
}

/** Mục tiêu của một hồi trong hồ sơ truyện. */
export interface ActGoal {
  /** Số hồi, đếm từ 1. */
  act: number;
  /** Mục tiêu của hồi, một câu. */
  goal: string;
}

/**
 * Cắt một câu thành nhãn ngắn ở ranh giới từ.
 * @param sentence - Câu gốc.
 * @returns Nhãn không quá ACT_LABEL_MAX_CHARS ký tự, thêm dấu … khi bị cắt.
 */
function shortLabel(sentence: string): string {
  const text = sentence.trim();
  if (text.length <= ACT_LABEL_MAX_CHARS) {
    return text;
  }

  const cut = text.slice(0, ACT_LABEL_MAX_CHARS);
  const lastSpace = cut.lastIndexOf(" ");
  const atWord = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;

  const label = `${atWord.trimEnd()}…`;

  return label;
}

/**
 * Nhãn ngắn của năm hồi: mục tiêu hồi trong hồ sơ truyện, hồi thiếu thì dùng tên mặc định.
 * @param goals - Mục tiêu các hồi của hồ sơ truyện hiện hành, null khi không có.
 * @param fallbackNames - Tên mặc định của các hồi, theo thứ tự.
 * @returns Đúng 5 nhãn.
 */
export function actLabels(goals: readonly ActGoal[] | null, fallbackNames: readonly string[]): string[] {
  const goalOf = (act: number): string => {
    const found = (goals ?? []).find((entry) => entry.act === act && entry.goal.trim() !== "");

    return found ? shortLabel(found.goal) : "";
  };
  const labelOf = (_share: number, index: number): string => goalOf(index + 1) || fallbackNames[index] || "";

  return LIFE_ACT_SHARES.map(labelOf);
}
