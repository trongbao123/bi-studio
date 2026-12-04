import { expect, it, vi } from "vitest";
import { directLifeOpening, measuredHookSeconds } from "./life-dialogue-hook";
import { NARRATOR, type Script } from "./voice-cast";

const script: Script = { narrator: { gender: "female", age: 58 }, characters: [], turns: [
  { speaker: NARRATOR, style: "", text: "Tôi đã về nhà." },
  { speaker: "Lan", style: "urgent", text: "Trả lại sổ đỏ cho mẹ!" },
  { speaker: NARRATOR, style: "sad", text: "Bà nắm chặt tay." },
] };
const original = "Tôi đã về nhà. Lan quát: “Trả lại sổ đỏ cho mẹ!” Bà nắm chặt tay.";

it("đưa nguyên văn thoại lên trước, thân giữ thứ tự và không đọc lại câu đó", async () => {
  const pick = vi.fn();
  const result = await directLifeOpening(script, original, pick);
  expect(result.quote).toBe("Trả lại sổ đỏ cho mẹ!");
  expect(result.script.turns.map(t => t.text)).toEqual(["Trả lại sổ đỏ cho mẹ! <long pause>", "Tôi đã về nhà.", "Bà nắm chặt tay."]);
  expect(result.script.turns[0].speaker).toBe("Lan");
  expect(pick).not.toHaveBeenCalled();
});

it("giữ lại khi kịch bản thiếu thoại đã xác minh", async () => {
  await expect(directLifeOpening(script, "Tôi đã về nhà.", vi.fn())).rejects.toThrow(/thoại/);
});

it("đo tới cuối câu thoại trên timeline thật, kể cả khi phụ đề tách câu", () => {
  expect(measuredHookSeconds("Mẹ ơi! Dừng lại.", [{ start: 0, end: 1, text: "Mẹ ơi!" }, { start: 1, end: 3.2, text: "Dừng lại." }])).toBe(3.2);
});

it("chọn giữa các câu nguyên văn và giữ nguyên người nói cùng thứ tự phần thân", async () => {
  const turns = [{ speaker: "Lan", style: "", text: "Chào mẹ!" }, ...script.turns];
  const source = `“Chào mẹ!” ${original}`;
  const pick = vi.fn(async () => "Trả lại sổ đỏ cho mẹ!");
  const result = await directLifeOpening({ ...script, turns }, source, pick);
  expect(pick).toHaveBeenCalledWith(["Chào mẹ!", "Trả lại sổ đỏ cho mẹ!"]);
  expect(result.script.turns.slice(1).map(turn => turn.text)).toEqual(["Chào mẹ!", "Tôi đã về nhà.", "Bà nắm chặt tay."]);
  await expect(directLifeOpening({ ...script, turns }, source, async () => "Câu tự bịa")).rejects.toThrow(/nguyên văn/);
});

it("chữ trên biển báo do người kể thuật lại không phải lời thoại", async () => {
  const text = "Biển báo ghi “Cấm vào”.";
  const sign = { ...script, turns: [{ speaker: NARRATOR, style: "", text }] };
  await expect(directLifeOpening(sign, text, vi.fn())).rejects.toThrow(/thoại/);
});
