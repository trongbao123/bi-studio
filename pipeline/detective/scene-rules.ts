import { z } from "zod";
import vocabulary from "../../ve2d/kho/tu-vung.json";

const PAPER = "giay";
const CLOCK_PROPS: readonly string[] = ["dong_ho", "hai_dong_ho"];
const CLOCK_TIME = /^\d{1,2}:\d\d$/;
const WORDS = /[\p{L}\p{N}]+/gu;
const LIMITS = {
  sceneSeconds: 9.5, minSceneSeconds: 0.9, cardChars: 38, labelChars: 26, unquotedShare: 0.34,
  people: 3, props: 3, cards: 2, roomProps: 1, roomPeopleWithProp: 2, roomCards: 1,
  boardSeconds: 45, boardMinRows: 3, boardMaxRows: 8, boardColumns: 3, boardPeople: 1,
} as const;

const personSchema = z.object({
  ai: z.string(), cam: z.string().optional(), dang: z.string().optional(),
  noi: z.boolean().default(false), di: z.enum(["", "vao", "ra"]).default(""), ngoi: z.boolean().default(false),
});
const propSchema = z.object({ ten: z.string(), ghi: z.string().optional(), dong: z.number().int() });
const cardSchema = z.object({ chu: z.string(), dong: z.number().int(), do: z.boolean().default(false) });
const boardSchema = z.object({
  tieuDe: z.string(), cot: z.array(z.string()).default([]),
  hang: z.array(z.object({ chu: z.string(), dong: z.number().int() })),
});

/** Một cảnh do AI chọn: phủ lời từ dòng `tu` tới dòng `den`; tên trường giữ như bộ vẽ đọc. */
export const sceneSchema = z.object({
  tu: z.number().int(), den: z.number().int(), nen: z.string(), dem: z.boolean().default(false), can: z.boolean().default(false),
  nv: z.array(personSchema).default([]), do: z.array(propSchema).default([]), the: z.array(cardSchema).default([]),
  bang: boardSchema.optional(),
});

/** Cảnh đã đúng khuôn, chưa chắc đúng luật. */
export type Scene = z.infer<typeof sceneSchema>;

/** Một dòng phụ đề. */
export interface Caption {
  /** Giây bắt đầu. */
  start: number;
  /** Giây kết thúc. */
  end: number;
  /** Chữ trên hình. */
  text: string;
}

/** Khoảng dòng phụ đề giao cho một lượt AI, tính cả hai đầu. */
export interface CaptionRange {
  /** Dòng đầu. */
  from: number;
  /** Dòng cuối. */
  to: number;
}

/** Thứ cần để chấm một lượt chia cảnh. */
export interface SceneReview {
  /** Các cảnh AI trả về. */
  scenes: readonly Scene[];
  /** Phụ đề của cả tập. */
  captions: readonly Caption[];
  /** Khoảng dòng phải phủ kín. */
  range: CaptionRange;
  /** Khoá mọi nhân vật được dùng. */
  cast: ReadonlySet<string>;
}

type Rule = readonly [failed: boolean, message: string];

const wordsOf = (text: string) => text.toLowerCase().normalize("NFC").match(WORDS) ?? [];
const failedMessages = (rules: readonly Rule[]) => rules.flatMap(([failed, message]) => (failed ? [message] : []));
const hasKey = (table: object, key: string) => Object.hasOwn(table, key);

function sceneSeconds({ tu, den }: Scene, captions: readonly Caption[]): number {
  const end = captions[den + 1]?.start ?? captions[den].end;

  return end - captions[tu].start;
}

function layoutProblems(scene: Scene): string[] {
  const { nen, can, nv, do: props, the: cards, bang: board } = scene;
  const onPaper = nen === PAPER;
  const speakers = nv.filter((person) => person.noi);
  const presentNames = nv.map((person) => person.ai);
  const names = new Set(presentNames);
  const elementCount = nv.length + props.length + cards.length;
  const rules: Rule[] = [
    [!hasKey(vocabulary.nen, nen), `không có nền ${nen}`],
    [nv.length > LIMITS.people || props.length > LIMITS.props || cards.length > LIMITS.cards, "quá nhiều phần tử"],
    [elementCount === 0 && !board, "cảnh trống"],
    [can && (nv.length !== 1 || props.length > 0), "cận mặt phải đúng 1 nhân vật, không đồ vật"],
    [can && onPaper, "cận mặt phải dùng nền nơi đang diễn ra, không dùng giay"],
    [!onPaper && (props.length > LIMITS.roomProps || (props.length > 0 && nv.length > LIMITS.roomPeopleWithProp)), "ngoài nền giay chỉ được 1 đồ vật và 2 nhân vật"],
    [!onPaper && !can && cards.length > LIMITS.roomCards, "cảnh trong phòng chỉ được 1 thẻ"],
    [speakers.length > 1, "chỉ 1 người nói"],
    [names.size < nv.length, "trùng nhân vật"],
  ];

  return failedMessages(rules);
}

function onePersonProblems({ ai, cam, dang }: Scene["nv"][number], cast: ReadonlySet<string>): string[] {
  const emotion = cam ?? "";
  const pose = dang ?? "";
  const rules: Rule[] = [
    [!cast.has(ai), `không có nhân vật ${ai}`],
    [Boolean(cam) && !vocabulary.camXuc.includes(emotion), `không có cảm xúc ${cam}`],
    [Boolean(dang) && !hasKey(vocabulary.dang, pose), `không có dáng ${dang}`],
  ];

  return failedMessages(rules);
}

function personProblems({ nv }: Scene, cast: ReadonlySet<string>): string[] {
  return nv.flatMap((person) => onePersonProblems(person, cast));
}

function onePropProblems({ ten, ghi = "" }: Scene["do"][number]): string[] {
  const known: Record<string, { ma: string; canChu?: boolean }> = vocabulary.doVat;
  const parts = ghi.split("|");
  const isTooLong = parts.some((part) => part.length > LIMITS.labelChars);
  const rules: Rule[] = [
    [!hasKey(known, ten), `không có đồ vật ${ten}`],
    [Boolean(known[ten]?.canChu) && !ghi, `${ten} thiếu "ghi"`],
    [CLOCK_PROPS.includes(ten) && !CLOCK_TIME.test(ghi), 'đồng hồ cần "ghi":"giờ:phút"'],
    [isTooLong, `"ghi" của ${ten} quá dài (mỗi phần tối đa ${LIMITS.labelChars} ký tự)`],
  ];

  return failedMessages(rules);
}

function propProblems({ do: props }: Scene): string[] {
  return props.flatMap(onePropProblems);
}

function oneTextProblems(text: string, spokenWords: ReadonlySet<string>): string[] {
  const words = wordsOf(text);
  const added = words.filter((word) => !spokenWords.has(word));
  const addedList = added.join(", ");
  const rules: Rule[] = [
    [words.length === 0 || text.length > LIMITS.cardChars, `chữ "${text}" trống hoặc quá ${LIMITS.cardChars} ký tự`],
    [added.length > words.length * LIMITS.unquotedShare, `chữ "${text}" không lấy từ lời (${addedList})`],
  ];

  return failedMessages(rules);
}

/** Chữ trên hình phải là lời của chính cảnh đó, để máy không tự thêm tình tiết vào án có thật. */
function quoteProblems(texts: readonly string[], spokenWords: ReadonlySet<string>): string[] {
  return texts.flatMap((text) => oneTextProblems(text, spokenWords));
}

function boardProblems({ nen, nv, do: props, the: cards, bang: board }: Scene, cast: ReadonlySet<string>): string[] {
  if (!board) {
    return [];
  }

  const { cot: columns, hang: rows } = board;
  const strangers = columns.filter((name) => !cast.has(name));

  const extraCount = props.length + cards.length;
  const strangerList = strangers.join(", ");
  const rules: Rule[] = [
    [nen !== PAPER, "bảng chỉ đặt trên nền giay"],
    [nv.length > LIMITS.boardPeople || extraCount > 0, "cảnh có bảng chỉ được thêm 1 nhân vật, không đồ vật, không thẻ"],
    [rows.length < LIMITS.boardMinRows || rows.length > LIMITS.boardMaxRows, `bảng phải có ${LIMITS.boardMinRows} tới ${LIMITS.boardMaxRows} hàng`],
    [columns.length === 1 || columns.length > LIMITS.boardColumns, `bảng so sánh phải có 2 tới ${LIMITS.boardColumns} cột`],
    [strangers.length > 0, `cột của bảng không có nhân vật ${strangerList}`],
  ];

  return failedMessages(rules);
}

function singleSceneProblems(scene: Scene, { captions, cast }: SceneReview): string[] {
  const { tu, den, the: cards, bang: board, do: props } = scene;
  const seconds = sceneSeconds(scene, captions);
  const longest = board ? LIMITS.boardSeconds : LIMITS.sceneSeconds;
  const spoken = captions.slice(tu, den + 1).map(({ text }) => text).join(" ");
  const words = wordsOf(spoken);
  const spokenWords = new Set(words);
  const shown = [...cards, ...(board?.hang ?? [])];
  const timed = [...shown, ...props];
  const duration = seconds.toFixed(1);
  const isOutsideScene = timed.some(({ dong }) => dong < tu || dong > den);
  const timingRules: Rule[] = [
    [seconds > longest && den > tu, `dài ${duration} giây, tách ra`],
    [seconds < LIMITS.minSceneSeconds, `chỉ ${duration} giây, gộp với cảnh bên cạnh`],
    [isOutsideScene, '"dong" phải nằm trong cảnh'],
  ];
  const shownTexts = shown.map(({ chu }) => chu);
  const timing = failedMessages(timingRules);
  const layout = layoutProblems(scene);
  const people = personProblems(scene, cast);
  const objects = propProblems(scene);
  const table = boardProblems(scene, cast);
  const quotes = quoteProblems(shownTexts, spokenWords);
  const problems = [...timing, ...layout, ...people, ...objects, ...table, ...quotes];

  return problems;
}

/**
 * Chấm một lượt chia cảnh.
 * @param review - cảnh, phụ đề, khoảng dòng và dàn vai
 * @returns các lỗi để AI sửa, rỗng khi đạt
 */
export function sceneProblems(review: SceneReview): string[] {
  const { scenes, range } = review;
  const problems: string[] = [];
  let next = range.from;
  for (const scene of scenes) {
    const label = `cảnh ${scene.tu}-${scene.den}`;
    if (scene.tu !== next) {
      problems.push(`${label}: phải bắt đầu ở dòng ${next}`);
    }

    const isOutsideRange = scene.tu < range.from || scene.den > range.to || scene.den < scene.tu;
    if (isOutsideRange) {
      return [...problems, `${label}: số dòng ngoài phạm vi ${range.from}-${range.to}`];
    }

    const found = singleSceneProblems(scene, review);
    problems.push(...found.map((problem) => `${label}: ${problem}`));
    next = scene.den + 1;
  }

  if (next <= range.to) {
    problems.push(`còn thiếu từ dòng ${next} tới ${range.to}`);
  }

  return problems;
}
