import { describe, expect, it } from "vitest";
import { parseBoardQuery } from "./board-query";
import { BoardView } from "./enums/BoardView.enum";

describe("AC-14 bộ lọc trang bộ truyện", () => {
  it("mặc định Kanban, không lọc; đọc view=table, mine=1, q đã cắt khoảng trắng", () => {
    expect(parseBoardQuery({})).toEqual({ view: BoardView.Kanban, onlyMine: false, search: "" });
    expect(parseBoardQuery({ view: "table", mine: "1", q: "  vali " })).toEqual({ view: BoardView.Table, onlyMine: true, search: "vali" });
    expect(parseBoardQuery({ view: "lạ", mine: "0" })).toMatchObject({ view: BoardView.Kanban, onlyMine: false });
  });
});
