import { Archivo, Source_Serif_4 } from "next/font/google";

/** Chữ tiêu đề và giao diện của trang chương (bản sắc "Phòng chiếu"): Archivo, trục độ rộng để dựng chữ hẹp đậm. */
export const chapterDisplayFont = Archivo({
  variable: "--font-ch-display",
  subsets: ["vietnamese", "latin"],
  axes: ["wdth"],
  display: "swap", // clean-scan-allow: next/font chỉ nhận giá trị literal viết thẳng
});

/** Chữ đọc truyện của trình đọc sách: Source Serif 4, trục kích thước quang học. */
export const chapterReadFont = Source_Serif_4({
  variable: "--font-ch-read",
  subsets: ["vietnamese", "latin"],
  axes: ["opsz"],
  display: "swap", // clean-scan-allow: next/font chỉ nhận giá trị literal viết thẳng
});
