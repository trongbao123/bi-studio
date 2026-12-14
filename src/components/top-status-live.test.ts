import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { bySource, type UsageRow } from "@/lib/ai/sources";
import type { MoneyChip } from "@/lib/live/money-text";
import type { LiveStatus } from "@/lib/live/types";

vi.mock("@/lib/live/store", () => ({ useLive: () => ({ status: null, stats: null }) }));

import { TopStatusLive } from "./top-status-live";

const CODEX_PLAN_MODEL = "codex (gói)";
const MONEY: MoneyChip[] = [{ name: "Sử Ký", hours: 529.4, goalHours: 4000, subs: 18, goalSubs: 1000, at: null }];

function statusOf(rows: UsageRow[], queued: number): LiveStatus {
  return { rendering: null, kaggle: null, queued, today: bySource(rows), cliOk: { claude: true, chatgpt: true }, imageRoutes: ["codex"] };
}

function render(rows: UsageRow[], money: MoneyChip[] = MONEY, queued = 0): string {
  return renderToStaticMarkup(
    createElement(TopStatusLive, { initial: statusOf(rows, queued), channel: null, channelUrl: "https://youtube.com", money }),
  );
}

describe("TopStatusLive", () => {
  it("AC-2: nói bằng chữ 'Giờ xem 529/4.000' và 'Sub 18/1.000'", () => {
    const markup = render([]);

    expect(markup).toContain("Giờ xem 529/4.000");
    expect(markup).toContain("Sub 18/1.000");
  });

  it("AC-2: hai kênh thì mỗi kênh một cụm có tên kênh", () => {
    const second: MoneyChip = { name: "Đời", hours: 10, goalHours: 4000, subs: 2, goalSubs: 1000, at: null };
    const markup = render([], [...MONEY, second]);

    expect(markup).toContain("Sử Ký");
    expect(markup).toContain("Đời");
    expect(markup).toContain("Giờ xem 10/4.000");
  });

  it("AC-2: đèn AI gộp một chip 'AI ổn' khi không nguồn nào hết lượt", () => {
    const markup = render([]);

    expect(markup).toContain("AI ổn");
    expect(markup).not.toContain("hết lượt");
  });

  it("AC-2: nguồn ảnh hết lượt thì chip 'Ảnh hết lượt', không còn 'AI ổn'", () => {
    const markup = render([{ day: "2026-12-14", model: CODEX_PLAN_MODEL, calls: 0, limited: true }]);

    expect(markup).toContain("Ảnh hết lượt");
    expect(markup).not.toContain("AI ổn");
  });

  it("AC-2: không còn danh sách đèn chỉ có biểu tượng (mỗi nguồn một số/limit)", () => {
    const markup = render([]);

    expect(markup).not.toContain("Xem hạn mức AI");
    expect(markup.match(/href="\/usage"/g)).toHaveLength(1);
  });

  it("AC-2: chip AI ẩn ở điện thoại bằng !hidden (chip.css ngoài layer không được thắng utility)", () => {
    const markup = render([]);

    expect(markup).toMatch(/class="chip chip-ok !hidden[^"]*lg:!inline-flex"/);
  });

  it("AC-2: chip hàng chờ có bản rút gọn 'Chờ dựng 23' cho điện thoại, không tràn ô trạng thái", () => {
    const markup = render([], MONEY, 23);

    expect(markup).toContain("Chờ dựng 23");
    expect(markup).toContain("23 video đang chờ dựng");
    expect(markup).toContain("min-w-0 max-w-full");
  });

  it("AC-2: tên kênh trong cụm tiền đủ rộng để đọc trọn ở màn hình lớn", () => {
    const second: MoneyChip = { name: "Chuyện Đời Lắng Đọng", hours: 10, goalHours: 4000, subs: 2, goalSubs: 1000, at: null };

    expect(render([], [...MONEY, second])).toContain("max-w-56");
  });
});
