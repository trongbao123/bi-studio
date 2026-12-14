import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SourceDay } from "@/lib/ai/sources";
import type { MoneyChip } from "@/lib/live/money-text";
import type { LiveStatus } from "@/lib/live/types";

vi.mock("@/lib/live/store", () => ({ useLive: () => ({ status: null, stats: null }) }));

import { TopStatusLive } from "./top-status-live";

const LIMITED_DAY: SourceDay = { calls: 3, limited: true, models: [] };
const MONEY: MoneyChip[] = [{ name: "Sử Ký", hours: 529.4, goalHours: 4000, subs: 18, goalSubs: 1000, at: null }];

function statusOf(today: LiveStatus["today"]): LiveStatus {
  return { rendering: null, kaggle: null, queued: 0, today, cliOk: { claude: true, chatgpt: true } };
}

function render(today: LiveStatus["today"], money: MoneyChip[] = MONEY): string {
  return renderToStaticMarkup(
    createElement(TopStatusLive, { initial: statusOf(today), initialChannelStat: null, channel: null, channelUrl: "https://youtube.com", money }),
  );
}

describe("TopStatusLive", () => {
  it("AC-2: nói bằng chữ 'Giờ xem 529/4.000' và 'Sub 18/1.000'", () => {
    const markup = render({});

    expect(markup).toContain("Giờ xem 529/4.000");
    expect(markup).toContain("Sub 18/1.000");
  });

  it("AC-2: hai kênh thì mỗi kênh một cụm có tên kênh", () => {
    const second: MoneyChip = { name: "Đời", hours: 10, goalHours: 4000, subs: 2, goalSubs: 1000, at: null };
    const markup = render({}, [...MONEY, second]);

    expect(markup).toContain("Sử Ký");
    expect(markup).toContain("Đời");
    expect(markup).toContain("Giờ xem 10/4.000");
  });

  it("AC-2: đèn AI gộp một chip 'AI ổn' khi không nguồn nào hết lượt", () => {
    const markup = render({});

    expect(markup).toContain("AI ổn");
    expect(markup).not.toContain("hết lượt");
  });

  it("AC-2: nguồn ảnh hết lượt thì chip 'Ảnh hết lượt', không còn 'AI ổn'", () => {
    const markup = render({ "chatgpt-image": LIMITED_DAY, cloudflare: LIMITED_DAY, deepinfra: LIMITED_DAY });

    expect(markup).toContain("Ảnh hết lượt");
    expect(markup).not.toContain("AI ổn");
  });

  it("AC-2: không còn danh sách đèn chỉ có biểu tượng (mỗi nguồn một số/limit)", () => {
    const markup = render({});

    expect(markup).not.toContain("Xem hạn mức AI");
    expect(markup.match(/rounded-full/g)?.length ?? 0).toBeLessThanOrEqual(3);
  });
});
