import { describe, expect, it, vi } from "vitest";
import FilmEditingLibrary from "./page";

const { redirect } = vi.hoisted(() => ({ redirect: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect }));

describe("Xưởng phim cũ", () => {
  it("chuyển hướng sang Truyện, giữ route cho link cũ", () => {
    FilmEditingLibrary();

    expect(redirect).toHaveBeenCalledWith("/stories");
  });
});
