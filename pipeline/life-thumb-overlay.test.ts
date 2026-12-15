import { describe, expect, it } from "vitest";
import { auditedLifeThumbnailCaption, elderThumbnailCaptionIssues, lifeThumbnailCaption, lifeThumbnailCaptionIssues } from "./life-thumb-overlay";
import { lifeThumbnailOverlaySvg } from "./life-thumb-lettering";

describe("AC-4 · câu nói thumbnail đã audit", () => {
  it("giữ trọn câu đã duyệt khi chia 2–3 dòng, tối đa 7 chữ mỗi dòng", () => {
    const caption = "Tôi trở về sau 10 năm, vợ đóng cổng trước mặt tôi";
    const lines = auditedLifeThumbnailCaption(caption);
    expect(lines.join(" ")).toBe(caption.toUpperCase());
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.every(line => line.split(/\s+/u).length <= 7)).toBe(true);
    expect(lines.join(" ")).not.toContain("…");
  });

  it("chặn chuỗi nhãn phân tách bằng dấu gạch chéo", () => {
    const captions = ["10 NĂM / CỔNG SẮT QUÁN VỢ / ĐÓNG SẦM"];
    for (const caption of captions) {
      expect(lifeThumbnailCaptionIssues(caption).length, caption).toBeGreaterThan(0);
      expect(() => auditedLifeThumbnailCaption(caption), caption).toThrow();
    }
  });

  it("không cho chữ cắt cụt hoặc câu quá dài đi vào renderer đã audit", () => {
    for (const caption of ["", "Tôi không bán căn nhà…", "Tôi trở về nhà sau mười năm rồi nhìn thấy người vợ cũ đang đứng ngay trước cánh cổng sắt đóng kín trước mặt tôi"]) {
      expect(lifeThumbnailCaptionIssues(caption).length, caption).toBeGreaterThan(0);
      expect(() => auditedLifeThumbnailCaption(caption), caption).toThrow();
    }
  });

  it("N21 · không chặn câu có thời lượng đầu câu hoặc động từ ngoài danh sách cố định", () => {
    const captions = ["10 NĂM CỔNG SẮT NHÀ MẸ VẪN MỞ", "10 NĂM CHỜ CON VỀ", "10 NĂM ĐỢI CON VỀ", "27 NĂM TÔI NUÔI CON", "SAO CON NỠ LÀM VẬY?", "CON ĐÃ ĐÁNH MẸ", "TÔI MẤT TẤT CẢ", "TÔI NỢ MẸ CẢ ĐỜI", "TÔI NỢ MẸ MỘT LỜI XIN LỖI", "MẸ GIỮ SỔ ĐỎ CĂN NHÀ", "10 NĂM SAU CỔNG SẮT NHÀ VỢ VẪN MỞ"];
    for (const caption of captions) {
      expect(lifeThumbnailCaptionIssues(caption), caption).toEqual([]);
      const lines = auditedLifeThumbnailCaption(caption);
      expect(lines.join(" ")).toBe(caption);
      expect(lines.length).toBeGreaterThanOrEqual(2);
      expect(lines.length).toBeLessThanOrEqual(3);
      expect(lines.every(line => line.split(/\s+/u).length <= 7)).toBe(true);
    }
  });

  it("cho phép câu nói đủ chủ thể hành động và giữ phủ định, tiền đề, đại lượng", () => {
    for (const caption of ["Tôi không bán nhà cho con", "Nếu con về thì mẹ mới mở cửa", "Mẹ trả 2,5 tỷ để cứu con", "Vợ vẫn đợi tôi sau 10 năm", "THỬ LÒNG CÁC CON", "TƯỞNG TÔI TRẮNG TAY?", "ÔNG LÀ AI?", "LY HÔN 27 NĂM! VỢ CŨ LÀ TRƯỞNG KHOA!", "Quang trắng tay trở về", "Liên đứng bên nồi bún riêu"]) {
      expect(lifeThumbnailCaptionIssues(caption), caption).toEqual([]);
      expect(auditedLifeThumbnailCaption(caption).join(" ")).toBe(caption.toUpperCase());
    }
  });

  it("chặn câu nhiều chữ dài thay vì thu nhỏ hoặc cắt mất lời", () => {
    const caption = "Tôi tưởng người trưởng phòng thường xuyên chuyển nhượng quyền thừa hưởng";
    expect(lifeThumbnailCaptionIssues(caption).length).toBeGreaterThan(0);
    expect(() => auditedLifeThumbnailCaption(caption)).toThrow();
  });
});

describe("AC-4 · chữ phủ thumbnail truyện đời", () => {
  const title = "10 năm sau, con đóng sầm cổng";

  it("golden · thay chữ lệch lời hứa bằng hai vế nguyên gốc và giữ số thật", () => {
    const lines = lifeThumbnailCaption({ title, suggestedText: "MẸ ÉP TÁI HỢP" });
    expect(lines).toEqual(["10 NĂM SAU", "CON ĐÓNG SẦM CỔNG"]);
    const svg = lifeThumbnailOverlaySvg(lines);
    expect(svg).toContain("10 NĂM SAU");
    expect(svg).toContain("CON ĐÓNG SẦM CỔNG");
    expect(svg).toContain('stroke-width=');
    expect(new Set([...svg.matchAll(/<text[^>]+fill="(#[0-9a-f]{6})"/gi)].map(match => match[1])).size).toBe(2);
  });

  it("giữ nguyên số thập phân và đơn vị trên cùng dòng", () => {
    const lines = lifeThumbnailCaption({ title: "Tôi trả 2,5 tỷ để cứu mẹ", suggestedText: "25 TỶ" });
    expect(lines.join(" ")).toContain("2,5 TỶ");
    expect(lines.some(line => line.includes("2,5 TỶ"))).toBe(true);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(3);
  });

  it("tiêu đề chỉ có thoại dùng chính câu hỏi, không bịa thời gian hoặc tiền", () => {
    const lines = lifeThumbnailCaption({ title: "“Ông là ai?” Con tôi đóng cổng", suggestedText: "NỢ 2 TỶ" });
    expect(lines).toEqual(["1 CÂU HỎI", "ÔNG LÀ AI?"]);
  });

  it("meta cũ thiếu số và lời thoại vẫn dựng được từ chính tiêu đề", () => {
    const lines = lifeThumbnailCaption({ title: "Con trả lại sổ đỏ cho mẹ", suggestedText: "NỢ 20 TỶ" });
    expect(lines.join(" ")).toBe("CON TRẢ LẠI SỔ ĐỎ CHO MẸ");
    expect(lines.length).toBeGreaterThanOrEqual(2);
  });
});

describe("nội dung chữ phủ đến từ tiêu đề chưa tin cậy", () => {
  it("không cắt mất chữ số đầu để khớp gợi ý ngắn hơn", () => {
    const lines = lifeThumbnailCaption({ title: "Sau 110 ngày, con mới gọi ba", suggestedText: "10 NGÀY" });
    expect(lines.join(" ")).toContain("110 NGÀY");
  });

  it("hiển thị dấu thẻ và dấu ampersand dưới dạng chữ", () => {
    const svg = lifeThumbnailOverlaySvg(["10 NĂM", "<SỔ ĐỎ> & GIẤY"]);
    expect(svg).toContain("&lt;SỔ ĐỎ&gt; &amp; GIẤY");
    expect(svg).not.toContain("<SỔ ĐỎ>");
  });
});

describe("thumbnail đọc trên điện thoại · video 6jZvUjRpk6M", () => {
  const title = "10 Năm Bỏ Vợ Nghèo Cưới Nhà Giàu, Tôi Trắng Tay Về Bị Đóng Sầm Cổng Sắt";
  it("giữ con số và hành động chốt khi gợi ý lệch: không dàn cả tiêu đề lên ảnh", () => {
    for (const suggestedText of ["MẸ ÉP TÁI HỢP", "10 NĂM"]) {
      expect(lifeThumbnailCaption({ title, suggestedText })).toEqual(["10 NĂM", "BỊ ĐÓNG SẦM", "CỔNG SẮT"]);
    }
  });
  it("chọn hành động với đồ vật trước cụm chỉ vị trí", () => {
    const headline = "10 Năm Bỏ Vợ Nghèo Để Lấy Người Giàu, Tôi Trắng Tay Đạp Xe Về, Đặt Giấy Từ Nhà Cạnh Mâm Trầu Cau";
    expect(lifeThumbnailCaption({ title: headline, suggestedText: "" }).join(" ")).toBe("10 NĂM ĐẶT GIẤY TỪ NHÀ");
  });
  it("dùng gợi ý ngắn nằm nguyên trong lời hứa, giữ đầy đủ phủ định", () => {
    expect(lifeThumbnailCaption({ title, suggestedText: "TRẮNG TAY" })).toEqual(["10 NĂM", "TRẮNG TAY"]);
    const refusal = "10 năm chờ, tôi không bán nhà cho con";
    expect(lifeThumbnailCaption({ title: refusal, suggestedText: "BÁN NHÀ" }).join(" ")).toContain("KHÔNG BÁN NHÀ");
    const longRefusal = "20 năm sau, tôi không bán căn nhà cha để lại dù cả họ kéo đến ép ký giấy bán nhà";
    const lines = lifeThumbnailCaption({ title: longRefusal, suggestedText: "BÁN NHÀ" });
    expect(lines.join(" ")).toContain("KHÔNG BÁN CĂN NHÀ");
    expect(lines.join(" ")).toContain("CĂN NHÀ CHA ĐỂ LẠI");
    expect(lines.every(line => line.length <= 20)).toBe(true);
  });
});

it("giữ chủ thể của hành động ở preview thật kể cả khi gợi ý bắt đầu giữa cụm danh từ", () => {
  const title = "10 Năm Bỏ Vợ Nghèo Lấy Người Giàu, Tôi Trắng Tay Đạp Xe Về, Nào Ngờ Cổng Sắt Quán Bún Đóng Sầm";
  for (const suggestedText of ["", "QUÁN BÚN ĐÓNG SẦM"]) {
    expect(lifeThumbnailCaption({ title, suggestedText })).toEqual(["10 NĂM", "CỔNG SẮT QUÁN BÚN", "ĐÓNG SẦM"]);
  }
});

it("giữ thể bị động, danh từ sau lượng từ và ý phủ định hoàn chỉnh", () => {
  const cases = [
    ["Mẹ Nuôi 3 Đứa Con Ăn Học, Về Già Bị Đuổi Ra Khỏi Nhà", "ĐUỔI RA KHỎI NHÀ", "3 ĐỨA CON BỊ ĐUỔI RA KHỎI NHÀ"],
    ["Mẹ Chồng Ép Tôi Ký Giấy, Tôi Không Ký Mà Gọi Luật Sư Tới Nhà Ngay", "", "KHÔNG KÝ MÀ GỌI LUẬT SƯ"],
    ["Vợ chưa từng nói với chồng bí mật suốt 30 năm", "", "CHƯA TỪNG NÓI VỚI CHỒNG BÍ MẬT"],
  ];
  for (const [title, suggestedText, expected] of cases) {
    const result = lifeThumbnailCaption({ title, suggestedText });
    expect(result.join(" ")).toContain(expected);
    expect(result.length).toBeLessThanOrEqual(3);
  }
});

it("lấy kết quả sau thì nhưng giữ tiền đề nếu kết quả chỉ là giả định", () => {
  const title = "10 Năm Bỏ Vợ Nghèo Lấy Người Giàu, Tôi Đạp Xe Về Trắng Tay Thì Cổng Sắt Quán Vợ Đóng Sầm Trước Mặt";
  expect(lifeThumbnailCaption({ title, suggestedText: "" })).toEqual(["10 NĂM", "CỔNG SẮT QUÁN VỢ", "ĐÓNG SẦM"]);
  for (const separator of [" ", ", "]) {
    const conditional = "3 năm chờ, nếu con về" + separator + "thì mẹ mới mở cửa";
    expect(lifeThumbnailCaption({title: conditional, suggestedText: "MỞ CỬA"}).join(" ")).toContain("NẾU CON VỀ THÌ MẸ MỚI MỞ CỬA");
  }
});

it("giữ chữ lớn khi câu cuối, câu đơn hoặc câu trích dẫn rất dài", () => {
  const titles = [
    "Bỏ Dự Án 10 Tỷ Về Lo Vợ Ghép Gan, Tôi Chết Lặng Khi Phát Hiện 2 Tỷ Tiền Viện Phí Bị Mẹ Lấy Mua Ô Tô Cho Em Trai",
    "Con Dâu Nghèo Bị Cả Nhà Chồng Khinh Thường Suốt Bao Năm Trời Đến Khi Bố Chồng Lâm Bệnh Nặng Phải Nhập Viện Gấp",
    "“Bà Bước Ra Khỏi Cái Nhà Này Thì Chỉ Có Nước Chết Đói Ngoài Đường!” – Mẹ Chồng Quát Con Dâu",
  ];
  for (const title of titles) {
    const lines = lifeThumbnailCaption({title, suggestedText: ""});
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.every(line => line.length <= 20)).toBe(true);
  }
});

it("keeps an audited two-word elder caption intact and rejects new captions outside the private rule", () => {
  expect(elderThumbnailCaptionIssues("GIỮ SỔ")).toEqual([]);
  expect(lifeThumbnailCaption({ title: "68 tuổi", suggestedText: "GIỮ SỔ", publicationAudited: true, elderAudience: true })).toEqual(["GIỮ SỔ"]);
  for (const invalid of ["Giữ sổ", "MẸ QUYẾT ĐỊNH TỰ SỐNG", "TÔI QUYẾT ĐỊNH SỐNG", "GIỮ / SỔ"]) {
    expect(elderThumbnailCaptionIssues(invalid).length).toBeGreaterThan(0);
  }
  const former = "Tôi không bán căn nhà";
  expect(lifeThumbnailCaption({ title: "68 tuổi", suggestedText: former, publicationAudited: true, elderAudience: true }).join(" ")).toBe(former.toUpperCase());
});
