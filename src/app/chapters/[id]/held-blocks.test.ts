import { describe, expect, it } from "vitest";
import { joinBlocks, replaceBlockText, splitBlocks } from "./held-blocks";

describe("splitBlocks / joinBlocks (AC-4: ghép lại đúng toàn văn)", () => {
  it("AC-4: chia theo dòng trống và giữ nguyên ký tự phân cách của từng khối", () => {
    const blocks = splitBlocks("Một.\n\nHai.\n\n\n\nBa.");

    expect(blocks).toEqual([
      { text: "Một.", separator: "\n\n" },
      { text: "Hai.", separator: "\n\n\n\n" },
      { text: "Ba.", separator: "" },
    ]);
  });

  it("AC-4: chuỗi rỗng không có khối nào và ghép lại vẫn rỗng", () => {
    expect(splitBlocks("")).toEqual([]);
    expect(joinBlocks(splitBlocks(""))).toBe("");
  });

  it("AC-4: không có dòng trống thì chỉ một khối, kể cả nhiều dòng đơn", () => {
    const blocks = splitBlocks("Dòng một\nDòng hai");

    expect(blocks).toEqual([{ text: "Dòng một\nDòng hai", separator: "" }]);
  });

  it("AC-4: CRLF được coi là dòng trống và giữ nguyên \\r\\n khi ghép lại", () => {
    const text = "Một.\r\n\r\nHai.\r\n\r\n\r\nBa.";

    expect(splitBlocks(text)).toHaveLength(3);
    expect(joinBlocks(splitBlocks(text))).toBe(text);
  });

  it("AC-4: dòng trống ở đầu và cuối được giữ", () => {
    const text = "\n\nĐầu\n\nCuối\n\n";

    expect(joinBlocks(splitBlocks(text))).toBe(text);
  });

  it("AC-4: bất biến joinBlocks(splitBlocks(x)) === x với 500 chuỗi ngẫu nhiên có xuống dòng", () => {
    const alphabet = ["a", " ", "\n", "\r", "\n\n", "\r\n", "ế", "."];
    let seed = 20261222;
    const next = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;

      return seed;
    };
    const failures: string[] = [];

    for (let round = 0; round < 500; round += 1) {
      const length = next() % 40;
      const text = Array.from({ length }, () => alphabet[next() % alphabet.length]).join("");
      if (joinBlocks(splitBlocks(text)) !== text) {
        failures.push(JSON.stringify(text));
      }
    }

    expect(failures).toEqual([]);
  });

  it("AC-4: sửa một khối chỉ đổi chữ của khối đó, phân cách và các khối khác giữ nguyên", () => {
    const blocks = splitBlocks("Một.\n\nHai.\n\n\nBa.");

    const edited = replaceBlockText(blocks, 1, "Hai đã sửa.");

    expect(joinBlocks(edited)).toBe("Một.\n\nHai đã sửa.\n\n\nBa.");
    expect(blocks[1].text).toBe("Hai.");
  });
});
