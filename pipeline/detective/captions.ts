import type { Caption } from "./scene-rules";

/** Dòng lời trong file .ass mang kiểu "C"; kiểu khác là chữ cố định như tên kênh. */
const SPOKEN_LINE = /^Dialogue: \d+,([\d:.]+),([\d:.]+),C,(?:[^,]*,){5}(.*)$/;
const STYLE_TAGS = /\{[^}]*\}|\\N/g;
const SECONDS_PER_MINUTE = 60;

/** Cộng dồn một phần giờ, phút hoặc giây vào tổng số giây. */
function addStampPart(total: number, part: string): number {
  const carried = total * SECONDS_PER_MINUTE;

  return carried + Number(part);
}

function secondsOf(stamp: string): number {
  const stampParts = stamp.split(":");

  return stampParts.reduce(addStampPart, 0);
}

function captionsOfLine(line: string): Caption[] {
  const spoken = SPOKEN_LINE.exec(line);
  if (!spoken) {
    return [];
  }

  const [, startStamp, endStamp, styled] = spoken;
  const start = secondsOf(startStamp);
  const end = secondsOf(endStamp);
  const text = styled.replace(STYLE_TAGS, " ").trim();
  const caption = { start, end, text };

  return [caption];
}

/**
 * Đọc các dòng lời của file phụ đề .ass.
 * @param ass - nội dung file
 * @returns các dòng theo thứ tự trong file
 */
export function readCaptions(ass: string): Caption[] {
  const lines = ass.split(/\r?\n/);

  return lines.flatMap(captionsOfLine);
}
