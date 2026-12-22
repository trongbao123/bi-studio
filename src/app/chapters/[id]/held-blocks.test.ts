import { describe, expect, it } from "vitest";
import { actNumbersOf, blockIndexAtOffset, countBlockWords, countEditedBlocks, groupBlocksByAct, joinBlocks, replaceBlockText, splitBlocks } from "./held-blocks";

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

describe("nhóm khối theo hồi và vị trí cảnh báo (AC-4, AC-10)", () => {
  it("AC-10: gộp khối liên tiếp cùng hồi thành nhóm, tên nhóm lấy từ nhãn hồi, thiếu nhãn thì 'Hồi N'", () => {
    const groups = groupBlocksByAct([1, 1, 2, 4], ["Bữa tối đầu năm", "Tiếng đũa"]);

    expect(groups).toEqual([
      { act: 1, label: "Bữa tối đầu năm", blockIndexes: [0, 1] },
      { act: 2, label: "Tiếng đũa", blockIndexes: [2] },
      { act: 4, label: "Hồi 4", blockIndexes: [3] },
    ]);
  });

  it("AC-10: không có dữ liệu hồi thì cả kịch bản là một nhóm", () => {
    expect(groupBlocksByAct([], [])).toEqual([]);
    expect(groupBlocksByAct([0, 0, 0].map(() => 1), [])).toEqual([{ act: 1, label: "Hồi 1", blockIndexes: [0, 1, 2] }]);
  });

  it("AC-10: tìm khối chứa một vị trí ký tự của toàn văn, -1 khi ngoài biên", () => {
    const blocks = splitBlocks("Một.\n\nHai hai.\n\nBa.");

    expect(blockIndexAtOffset(blocks, 0)).toBe(0);
    expect(blockIndexAtOffset(blocks, 7)).toBe(1);
    expect(blockIndexAtOffset(blocks, 17)).toBe(2);
    expect(blockIndexAtOffset(blocks, 999)).toBe(-1);
    expect(blockIndexAtOffset(blocks, -1)).toBe(-1);
  });

  it("AC-4: đếm khối đã sửa so với bản gốc và đếm từ của khối", () => {
    const original = splitBlocks("Một.\n\nHai.\n\nBa.");
    const edited = replaceBlockText(original, 2, "Ba sửa.");

    expect(countEditedBlocks(edited, original)).toBe(1);
    expect(countEditedBlocks(original, original)).toBe(0);
    expect(countBlockWords("Bà Hạnh  đáp,\ncái muỗi")).toBe(5);
    expect(countBlockWords("   ")).toBe(0);
  });

  it("AC-10: số hồi từng khối dùng dữ liệu trang khi khớp số khối, nếu không cả kịch bản là hồi 1", () => {
    const blocks = splitBlocks("a\n\nb\n\nc");

    expect(actNumbersOf(blocks, [1, 2, 2])).toEqual([1, 2, 2]);
    expect(actNumbersOf(blocks, [1, 2])).toEqual([1, 1, 1]);
    expect(actNumbersOf(blocks, [])).toEqual([1, 1, 1]);
  });
});
