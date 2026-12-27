import { expect, it } from "vitest";
import { WEB_ARTIST_USER_HINT } from "@/lib/web-artist/constants/web-artist.constant";
import { IMAGE_PROVIDERS } from "./routing";

it("AC-10 [YC-1] mọi chữ cho chủ kênh dùng tên extension BI Studio Web", () => {
  const shown = [WEB_ARTIST_USER_HINT, ...IMAGE_PROVIDERS.map(provider => provider.note)].join(" ");

  expect(shown).toContain("BI Studio Web");
  expect(shown).not.toContain("Web Artist");
});
