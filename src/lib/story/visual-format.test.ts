import { describe, expect, it } from "vitest";
import { newVideoFormat, radioNarratorVoice, usesRadioFormat, VisualFormat } from "./visual-format";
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

it("dùng cùng thông tin phân vai cho giọng đọc và chân dung radio", () => {
  expect(radioNarratorVoice({ gender: "female", age: 63 })).toBe(LIFE_TTS_VOICE_FEMALE);
  expect(radioNarratorVoice({ gender: "male", age: 41 })).toBe(LIFE_TTS_VOICE);
});
