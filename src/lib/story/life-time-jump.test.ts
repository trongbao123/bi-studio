import { describe, expect, it } from "vitest";
import { LIFE_TIME_JUMP_SCAN_WORDS } from "./constants/life-opening.constant";
import { openingTimeJump } from "./life-time-jump";

const SCENE = "«Đưa chìa khoá đây!» Người con gắt lên giữa bữa cơm. Ông Tâm đặt đũa xuống, hỏi lại cho rõ.";

describe("AC-4 nhận ra hồi đầu quay ngược thời gian", () => {
  it.each([
    "Mọi chuyện bắt đầu từ một buổi chiều mưa, khi ông Tâm vừa lãnh lương.",
    "Thật ra mọi chuyện đã bắt đầu từ ngày ông bán mảnh đất.",
    "Ba tuần trước, ông Tâm còn đang sơn lại cánh cổng.",
    "Bốn ngày trước, lúc người con dọn về, ông còn mừng lắm.",
    "Bởi mới có ba ngày trước thôi, ông Tâm còn nghĩ khác.",
    "Cách đây 5 hôm, ông Tâm còn đưa cháu đi học.",
    "Trước đó hai tuần, ông Tâm còn đang nằm viện.",
    "Quay ngược thời gian một chút để hiểu chuyện này.",
    "Mười sáu ngày trước, ông Tâm còn đang phơi lúa.",
    "Mười một tháng trước, từ hồi đầu năm, ông đã ký giấy.",
    "Hai mươi ngày trước, ông còn đứng bán ở chợ.",
    "Nửa tháng trước, ông vừa sửa lại mái hiên.",
    "Tuần trước, ông còn đưa cháu đi khám.",
    "Cách đây hơn ba tuần, ông còn giữ chìa khoá.",
    "Ba tuần trước ông Tâm còn đang sơn lại cổng.",
    "Mọi chuyện bắt đầu cách đây ba tuần, lúc ông rút tiền.",
    "Xin quay lại buổi sáng hôm đó cho rõ đầu đuôi.",
    "Vào ba tuần trước, ông Tâm còn giữ sổ.",
    "Hồi ba tuần trước ông còn đi làm thuê.",
    "Cách đó ba tuần, ông đã ký giấy vay.",
    "Ba tháng về trước, ông còn khoẻ.",
    "Câu chuyện bắt đầu khi ông Tâm còn giữ tiệm hồi đó.",
    "Câu chuyện bắt đầu khi người con về nhà ba tuần trước.",
  ])("bắt câu: %s", sentence => {
    expect(openingTimeJump(`${SCENE}\n\n${sentence}`)).toBe(sentence);
  });

  it.each([
    "Bà Út bán vé số đầu hẻm chạy trước ra mở cửa.",
    "Ông Tâm, người đã góp 150 triệu đồng mở quán từ 7 năm trước, đứng dậy.",
    "Bảy năm trước, ông Tâm góp vốn mở quán.",
    "Buổi sáng hôm đó, ông Tâm đang tưới cây.",
    "Gói quà được đứa cháu buộc từ chiều hôm trước.",
    "Ba ngày trước, nó còn gọi ba ngọt xớt, vậy mà bây giờ nó đuổi ông.",
    "Chuyện khiến ông Tâm hỏi cho ra lẽ thực ra đã bắt đầu từ khoản tiền tháng rồi.",
    "Ông Tâm quay lại dặn đừng để trễ.",
    "«Ba tuần trước, ba đã hứa với con rồi!» Người con nói lớn.",
    "Người con nói: \"Mọi chuyện bắt đầu từ ba đó.\"",
    "Bà hẹn mai quay lại ngày giỗ trước.",
    "Câu chuyện bắt đầu khi ông Tâm bước vào sân.",
    "Năm năm về trước, ông góp vốn mở tiệm.",
    "Vào ba tuần trước khi giỗ, bà thường dọn nhà.",
    "Ngày trước, người trong xóm hay qua lại.",
    "Ba ngày trước khi giỗ, bà thường lau bàn thờ.",
    "Người con hỏi: «Mười sáu ngày trước, ba đã nói gì?»",
  ])("không bắt câu: %s", sentence => {
    expect(openingTimeJump(`${SCENE}\n\n${sentence}`)).toBeNull();
  });

  it("chữ quay ngược sau cửa sổ 5 phút đầu thì bỏ qua", () => {
    const filler = Array.from({ length: LIFE_TIME_JUMP_SCAN_WORDS }, () => "chữ").join(" ");

    expect(openingTimeJump(`${filler}.\n\nBa tuần trước, ông còn khoẻ.`)).toBeNull();
  });

  it("cửa sổ quét ứng với 5 phút lời đọc", () => {
    expect(LIFE_TIME_JUMP_SCAN_WORDS).toBe(920);
  });
});
