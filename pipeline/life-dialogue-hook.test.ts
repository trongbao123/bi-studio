import { expect, it, vi } from "vitest";
import { directLifeOpening, measuredHookSeconds } from "./life-dialogue-hook";
import { lifeHookSecondsFor } from "./life-opening-render";
import { NARRATOR, type Script, type Turn } from "./voice-cast";

const script: Script = { narrator: { gender: "female", age: 58 }, characters: [], turns: [
  { speaker: NARRATOR, style: "", text: "Tôi đã về nhà." },
  { speaker: "Lan", style: "urgent", text: "Trả lại sổ đỏ cho mẹ!" },
  { speaker: NARRATOR, style: "sad", text: "Bà nắm chặt tay." },
] };
const original = "Tôi đã về nhà. Lan quát: “Trả lại sổ đỏ cho mẹ!” Bà nắm chặt tay.";

it("đưa nguyên văn thoại lên trước, thân giữ thứ tự và không đọc lại câu đó", async () => {
  const pick = vi.fn();
  const result = await directLifeOpening(script, original, pick);
  expect(result?.quote).toBe("Trả lại sổ đỏ cho mẹ!");
  expect(textsOf(result)).toEqual(["Trả lại sổ đỏ cho mẹ! <long pause>", "Tôi đã về nhà.", "Bà nắm chặt tay."]);
  expect(result?.script.turns[0].speaker).toBe("Lan");
  expect(pick).not.toHaveBeenCalled();
});

it("giữ lại khi kịch bản thiếu thoại đã xác minh", async () => {
  await expect(directLifeOpening(script, "Tôi đã về nhà.", vi.fn())).rejects.toThrow(/thoại/);
});

it("đo tới cuối câu thoại trên timeline thật, kể cả khi phụ đề tách câu", () => {
  expect(measuredHookSeconds("Mẹ ơi! Dừng lại.", [{ start: 0, end: 1, text: "Mẹ ơi!" }, { start: 1, end: 3.2, text: "Dừng lại." }])).toBe(3.2);
});

it("chọn giữa các câu nguyên văn và giữ nguyên người nói cùng thứ tự phần thân", async () => {
  const turns = [...script.turns, { speaker: "Lan", style: "", text: "Chào mẹ!" }];
  const source = `${original} “Chào mẹ!”`;
  const pick = vi.fn(() => Promise.resolve("Trả lại sổ đỏ cho mẹ!"));
  const result = await directLifeOpening({ ...script, turns }, source, pick);
  expect(pick).toHaveBeenCalledWith(["Trả lại sổ đỏ cho mẹ!", "Chào mẹ!"]);
  expect(textsOf(result)?.slice(1)).toEqual(["Tôi đã về nhà.", "Bà nắm chặt tay.", "Chào mẹ!"]);
  await expect(directLifeOpening({ ...script, turns }, source, () => Promise.resolve("Câu tự bịa"))).rejects.toThrow(/nguyên văn/);
});

it("chữ trên biển báo do người kể thuật lại không phải lời thoại", async () => {
  const text = "Biển báo ghi “Cấm vào”.";
  const sign = { ...script, turns: [{ speaker: NARRATOR, style: "", text }] };
  await expect(directLifeOpening(sign, text, vi.fn())).rejects.toThrow(/thoại/);
});

const GREETING = "Mến chào quý cô bác, anh chị đang lắng nghe trên kênh Chuyện Đời Lắng Đọng.";
const SPOKEN_LINE = "Bà cứ lên chuyến xe tám giờ sáng đi, tôi không rảnh mà giữ bà thêm ngày nào nữa.";
const AFTERMATH = "Câu nói lạnh tanh ấy của Trâm đã đẩy bà Sen ra khỏi nhà. Quý cô bác nghĩ sao?";
const BUS_STATION = "Chiều cuối tháng mười một, bà Sen ngồi ở bến xe.";

const narration = (text: string): Turn => ({ speaker: NARRATOR, style: "", text });
const line = ({ speaker, text }: Pick<Turn, "speaker" | "text">): Turn => ({ speaker, style: "", text });
const scriptOf = (turns: Turn[]): Script => ({ narrator: script.narrator, characters: [], turns });
const textsOf = (result: { script: Script } | null) => result?.script.turns.map((turn) => turn.text);
const lettersOf = (texts: readonly string[]) => Array.from(texts.join("").replace(/<[^>]*>/g, "").replace(/[^\p{L}\p{N}]/gu, "")).sort((left, right) => left.localeCompare(right)).join("");

it("AC-5 lời chào đứng trước câu thoại mở đầu thì chuyển xuống sau đoạn mở đầu, không mất không lặp", async () => {
  const source = `${GREETING} «${SPOKEN_LINE}» ${AFTERMATH}\n\n${BUS_STATION}`;
  const turns = [narration(GREETING), line({ speaker: "Trâm", text: SPOKEN_LINE }), narration(`${AFTERMATH} ${BUS_STATION}`)];
  const pick = vi.fn();
  const result = await directLifeOpening(scriptOf(turns), source, pick);
  expect(textsOf(result)).toEqual([SPOKEN_LINE, AFTERMATH, GREETING, BUS_STATION]);
  expect(result?.quote).toBe(SPOKEN_LINE);
  expect(lettersOf(textsOf(result) ?? [])).toBe(lettersOf(turns.map((turn) => turn.text)));
  expect(pick).not.toHaveBeenCalled();
});

it("AC-5 lời chào nằm chung một lượt với câu thoại vẫn được tách và chuyển xuống", async () => {
  const source = `${GREETING} «${SPOKEN_LINE}» ${AFTERMATH}\n\n${BUS_STATION}`;
  const turns = [narration(`${GREETING} «${SPOKEN_LINE}» ${AFTERMATH}`), narration(BUS_STATION)];
  const result = await directLifeOpening(scriptOf(turns), source, vi.fn());
  expect(textsOf(result)).toEqual([`«${SPOKEN_LINE}» ${AFTERMATH}`, GREETING, BUS_STATION]);
});

it("AC-4 truyện đã mở bằng câu thoại thì không nhấc câu trả lời phía sau lên đầu", async () => {
  const demand = "Ông già phá tường nhà tôi thì phải đền!";
  const reply = "Tường nhà cô bị nứt thì cô cứ mời người tới coi.";
  const source = `«${demand}» Liên chỉ thẳng tay.\n\nÔng Bảy đặt chổi xuống. «${reply}»`;
  const turns = [line({ speaker: "Liên", text: demand }), narration("Liên chỉ thẳng tay. Ông Bảy đặt chổi xuống."), line({ speaker: "Bảy", text: reply })];
  const pick = vi.fn(() => Promise.resolve(reply));
  const result = await directLifeOpening(scriptOf(turns), source, pick);
  expect(textsOf(result)).toEqual(turns.map((turn) => turn.text));
  expect(result?.quote).toBe(demand);
  expect(pick).not.toHaveBeenCalled();
});

it("AC-6 truyện không mở bằng câu thoại vẫn nhấc thoại, lời chào không đứng ngay sau câu được nhấc", async () => {
  const source = `${GREETING} ${BUS_STATION}\n\n“${SPOKEN_LINE}” Trâm gằn từng tiếng.`;
  const turns = [narration(`${GREETING} ${BUS_STATION}`), line({ speaker: "Trâm", text: SPOKEN_LINE }), narration("Trâm gằn từng tiếng.")];
  const result = await directLifeOpening(scriptOf(turns), source, vi.fn());
  expect(textsOf(result)).toEqual([`${SPOKEN_LINE} <long pause>`, BUS_STATION, GREETING, "Trâm gằn từng tiếng."]);
});

it("AC-6 không nhấc câu thoại có câu dẫn đứng trước, kẻo câu dẫn bị cụt", async () => {
  const anchored = "Từ bữa nay, tôi không gói thêm cái bánh nào nữa.";
  const free = "Má cười tươi lên coi!";
  const source = `Bà Lài đặt tạp dề lên bàn: “${anchored}”\n\nPhượng tái mặt. “${free}” Nồi bánh sôi.`;
  const turns = [narration("Bà Lài đặt tạp dề lên bàn:"), line({ speaker: "Lài", text: anchored }), narration("Phượng tái mặt."), line({ speaker: "Phượng", text: free }), narration("Nồi bánh sôi.")];
  const pick = vi.fn();
  const result = await directLifeOpening(scriptOf(turns), source, pick);
  expect(result?.quote).toBe(free);
  expect(pick).not.toHaveBeenCalled();
});

it("AC-6 chỉ còn câu thoại bị câu trước sau níu lại thì giữ nguyên thứ tự, không nhấc", async () => {
  const anchored = "Từ bữa nay, tôi không gói thêm cái bánh nào nữa.";
  const echoed = "Má cười tươi lên coi!";
  const source = `Bà Lài đặt tạp dề lên bàn: “${anchored}”\n\nĐêm mùng 7. “${echoed}” Câu nói ấy rơi xuống bên nồi bánh.`;
  const turns = [narration("Bà Lài đặt tạp dề lên bàn:"), line({ speaker: "Lài", text: anchored }), narration("Đêm mùng 7."), line({ speaker: "Phượng", text: echoed }), narration("Câu nói ấy rơi xuống bên nồi bánh.")];
  await expect(directLifeOpening(scriptOf(turns), source, vi.fn())).resolves.toBeNull();
});

it("AC-5 nhạc mở đầu đo tới hết câu thoại kể cả khi phụ đề gộp cả câu dẫn", () => {
  const cues = [{ start: 0, end: 4, text: "“Đi đi!” bà nói." }];
  const seconds = lifeHookSecondsFor({ opening: { quote: "Đi đi!", isNatural: true }, content: "", cues, warn: vi.fn() });
  expect(seconds).toBeGreaterThan(0);
  expect(seconds).toBeLessThan(4);
});

const PROLOGUE = "Bà Thu đứng trước cửa căn hộ.";

it.each([['“', '”'], ['"', '"'], ['«', '»']])("AC-4 câu thoại nhân vật bắt đầu bằng lời chào (%s) không bị coi là lời chào kênh", async (open, close) => {
  const greetingLine = "Chào cô bác, con mới về.";
  const source = `${open}${greetingLine}${close} Lan cúi đầu.\n\n${BUS_STATION}`;
  const turns = [line({ speaker: "Lan", text: greetingLine }), narration("Lan cúi đầu."), narration(BUS_STATION)];
  const result = await directLifeOpening(scriptOf(turns), source, vi.fn());
  expect(result?.script.turns).toEqual(turns);
  expect(result?.quote).toBe(greetingLine);
});

it.each([['“', '”'], ['"', '"'], ['«', '»']])("AC-5 lời chào đi trước thoại trong ngoặc %s vẫn được dời, không nhấc câu khác", async (open, close) => {
  const reply = "Tôi không đi đâu hết.";
  const source = `${GREETING} ${open}${SPOKEN_LINE}${close} ${AFTERMATH}\n\n${BUS_STATION} ${open}${reply}${close}`;
  const turns = [narration(GREETING), line({ speaker: "Trâm", text: SPOKEN_LINE }), narration(AFTERMATH), narration(BUS_STATION), line({ speaker: "Sen", text: reply })];
  const pick = vi.fn(() => Promise.resolve(reply));
  const result = await directLifeOpening(scriptOf(turns), source, pick);
  expect(textsOf(result)).toEqual([SPOKEN_LINE, AFTERMATH, GREETING, BUS_STATION, reply]);
  expect(result?.quote).toBe(SPOKEN_LINE);
  expect(pick).not.toHaveBeenCalled();
});

it("AC-6 nhấc được câu thoại trong ngoặc « » nằm trong lời người dẫn", async () => {
  const spoken = `«${SPOKEN_LINE}» Trâm gằn từng tiếng.`;
  const source = `${BUS_STATION}\n\n${spoken}`;
  const result = await directLifeOpening(scriptOf([narration(BUS_STATION), narration(spoken)]), source, vi.fn());
  expect(result?.quote).toBe(SPOKEN_LINE);
});

it("AC-5 câu thoại đứng riêng một đoạn thì đoạn dẫn ngay sau đọc liền, lời chào xuống sau đoạn dẫn", async () => {
  const echo = "Câu nói ấy rơi xuống giữa hành lang.";
  const source = `${GREETING}\n\n«${SPOKEN_LINE}»\n\n${echo}\n\n${PROLOGUE}`;
  const turns = [narration(GREETING), line({ speaker: "Trâm", text: SPOKEN_LINE }), narration(echo), narration(PROLOGUE)];
  const result = await directLifeOpening(scriptOf(turns), source, vi.fn());
  expect(textsOf(result)).toEqual([SPOKEN_LINE, echo, GREETING, PROLOGUE]);
});

it("AC-5 nội dung viết thoại, lời chào, rồi câu dẫn thì lời chào cũng được dời", async () => {
  const source = `«${SPOKEN_LINE}» ${GREETING} ${AFTERMATH}\n\n${BUS_STATION}`;
  const turns = [line({ speaker: "Trâm", text: SPOKEN_LINE }), narration(GREETING), narration(AFTERMATH), narration(BUS_STATION)];
  const result = await directLifeOpening(scriptOf(turns), source, vi.fn());
  expect(textsOf(result)).toEqual([SPOKEN_LINE, AFTERMATH, GREETING, BUS_STATION]);
});

it("AC-5 lời chào bị chia nhiều lượt thì dời hết", async () => {
  const hello = "Mến chào quý cô bác.";
  const listening = "Quý vị đang lắng nghe kênh Chuyện Đời Lắng Đọng.";
  const source = `${hello} ${listening} «${SPOKEN_LINE}» ${AFTERMATH}\n\n${BUS_STATION}`;
  const turns = [narration(hello), narration(listening), line({ speaker: "Trâm", text: SPOKEN_LINE }), narration(AFTERMATH), narration(BUS_STATION)];
  const result = await directLifeOpening(scriptOf(turns), source, vi.fn());
  expect(textsOf(result)).toEqual([SPOKEN_LINE, AFTERMATH, `${hello} ${listening}`, BUS_STATION]);
});

it.each([
  "Mến chào quý cô bác. Mời cô bác cùng lắng nghe.",
  "Mến chào quý cô bác. Hôm nay kênh xin gửi tới cô bác một câu chuyện.",
  "Xin chào tất cả quý vị.",
  "Xin kính chào quý khán giả.",
])("AC-5 nhận lời chào «%s»", async (hello) => {
  const source = `${hello} “${SPOKEN_LINE}” ${AFTERMATH}\n\n${BUS_STATION}`;
  const turns = [narration(hello), line({ speaker: "Trâm", text: SPOKEN_LINE }), narration(AFTERMATH), narration(BUS_STATION)];
  const result = await directLifeOpening(scriptOf(turns), source, vi.fn());
  expect(textsOf(result)).toEqual([SPOKEN_LINE, AFTERMATH, hello, BUS_STATION]);
});
