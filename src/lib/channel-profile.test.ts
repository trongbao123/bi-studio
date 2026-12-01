import { describe, expect, it } from "vitest";
import { channelProfile, publishHourLabel, titleMatches } from "./channel-profile";

describe("hồ sơ kênh lịch sử", () => {
  it("kênh lich-su có tên, nhịp đăng, hashtag, playlist riêng (không rơi về tiên hiệp)", () => {
    const p = channelProfile("lich-su");
    expect(p.youtubeTitle).toBe("Sử Ký Kể Chuyện");
    expect(p.publishEveryDays).toBe(3);
    expect(p.hashtags).toContain("#LichSu");
    expect(p.playlistLabel).toBe("Lịch Sử Kể Chuyện");
  });

  it("nhận tên kênh không phân biệt hoa thường", () => {
    expect(titleMatches("lich-su", "sử ký kể chuyện")).toBe(true);
  });
});

describe("giờ đăng theo kênh", () => {
  it("kênh gốc 15h VN (8h UTC), chuyện đời và lịch sử 19h VN (12h UTC)", () => {
    expect(channelProfile("main").publishHourUtc).toBe(8);
    expect(channelProfile("chuyen-doi").publishHourUtc).toBe(12);
    expect(channelProfile("lich-su").publishHourUtc).toBe(12);
  });

  it("kênh lạ / không có kênh rơi về giờ của kênh gốc", () => {
    expect(channelProfile("khong-co").publishHourUtc).toBe(8);
    expect(channelProfile(null).publishHourUtc).toBe(8);
  });

  it("nhãn giờ VN = giờ UTC + 7", () => {
    expect(publishHourLabel("main")).toBe("15h");
    expect(publishHourLabel("chuyen-doi")).toBe("19h");
  });
});
