import { describe, expect, it } from "vitest";
import { lifeNarratorVoice, newVideoFormat, usesRadioFormat, VisualFormat } from "./visual-format";
import { LIFE_GENRE, LIFE_TTS_VOICE, LIFE_TTS_VOICE_FEMALE } from "./life";

describe("AC-1 định dạng hình khi xếp hàng video mới", () => {
  it("chọn radio cho truyện đời trên kênh chuyện đời", () => {
    expect(newVideoFormat({ channel: "chuyen-doi", genre: LIFE_GENRE })).toBe(VisualFormat.RADIO);
  });

  it.each([
    { channel: "chuyen-doi", genre: "lịch sử" },
    { channel: "tu-tien", genre: LIFE_GENRE },
  ])("giữ đường dựng cảnh cho %o", (series) => {
    expect(newVideoFormat(series)).toBe(VisualFormat.SCENES);
  });
});


it("AC-1 phát lại theo định dạng đã lưu, chỉ cho phép RADIO trên đúng kênh", () => {
  const series = { channel: "chuyen-doi", genre: LIFE_GENRE };
  expect(usesRadioFormat({ visualFormat: null, series })).toBe(false);
  expect(usesRadioFormat({ visualFormat: VisualFormat.SCENES, series })).toBe(false);
  expect(usesRadioFormat({ visualFormat: VisualFormat.RADIO, series })).toBe(true);
  expect(usesRadioFormat({ visualFormat: VisualFormat.RADIO, series: { ...series, channel: "main" } })).toBe(false);
});

it("VOICE-NORTH AC-1 [YC-4] giọng người dẫn đã ghi được dùng lại, bản chưa ghi dùng ô male cố định (không đoán theo giới)", () => {
  expect(lifeNarratorVoice(LIFE_TTS_VOICE)).toBe(LIFE_TTS_VOICE);
  expect(lifeNarratorVoice(undefined)).toBe(LIFE_TTS_VOICE);
  expect(lifeNarratorVoice(undefined)).not.toBe(LIFE_TTS_VOICE_FEMALE);
});
