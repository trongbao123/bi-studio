import { describe, expect, it } from "vitest";
import { toPushMessage } from "./message";

const WEB = "https://bistudio.vercel.app";

describe("toPushMessage", () => {
  it("dòng đầu thành tiêu đề, bỏ thẻ HTML và giải mã thực thể", () => {
    const m = toPushMessage("❌ <b>Render lỗi</b> video #5 &amp; chương 3\nthiếu &lt;ảnh&gt;", WEB);
    expect(m.title).toBe("❌ Render lỗi video #5 & chương 3");
    expect(m.body).toBe("thiếu <ảnh>");
  });

  it("link WEB_URL trong tin thành đường dẫn tương đối để mở trong app, dòng link không lặp vào nội dung", () => {
    const m = toPushMessage(`🔎 <b>QC lại #7</b>\nTên video\n👉 ${WEB}/videos/7`, WEB);
    expect(m.url).toBe("/videos/7");
    expect(m.body).toBe("Tên video");
  });

  it("giữ query và bỏ qua link ngoài WEB_URL (vd link GitHub run)", () => {
    const m = toPushMessage(`Lỗi\nhttps://github.com/a/b/actions/runs/1\n👉 ${WEB}/chapters/9?tab=x`, WEB);
    expect(m.url).toBe("/chapters/9?tab=x");
  });

  it("không có link thì mở trang chủ", () => {
    expect(toPushMessage("Xong việc", WEB).url).toBe("/");
  });

  it("tin một dòng: tiêu đề là dòng đó, nội dung rỗng", () => {
    expect(toPushMessage("Xong việc", WEB)).toMatchObject({ title: "Xong việc", body: "" });
  });

  it("cắt tiêu đề và nội dung quá dài", () => {
    const m = toPushMessage(`${"a".repeat(200)}\n${"b".repeat(500)}`, WEB);
    expect(m.title.length).toBeLessThanOrEqual(80);
    expect(m.body.length).toBeLessThanOrEqual(240);
  });

  it("tin rỗng vẫn có tiêu đề mặc định", () => {
    expect(toPushMessage("  ", WEB).title).toBe("Bi-Studio");
  });
});
