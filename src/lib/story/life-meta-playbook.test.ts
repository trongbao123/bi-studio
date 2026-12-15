import { fixturePlaybook } from "../../../tests/fixtures/life-meta-playbook";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { getLifeMetaPlaybook, nearestLifeMetaExamples, rivalPerformance } from "./life-meta-playbook";

describe("AC-1 hiệu quả trên số người đăng ký và ngày xuất bản UTC", () => {
  const observation = { views: 9856, subscribers: 210, uploadedOn: "2026-12-13", observedAt: "2026-12-15T23:00:00Z" };
  it("phân biệt kênh nhỏ thật với số sub bị ẩn", () => {
    expect(rivalPerformance(observation)).toEqual({ breakoutRatio: 9856 / 210, viewsPerDay: 4928 });
    expect(rivalPerformance({ ...observation, subscribers: null }).breakoutRatio).toBeNull();
    expect(rivalPerformance({ ...observation, subscribers: 0 }).breakoutRatio).toBe(98.56);
  });
  it("video cùng ngày có mẫu số một ngày", () => {
    expect(rivalPerformance({ ...observation, uploadedOn: "2026-12-15" }).viewsPerDay).toBe(9856);
  });
});

describe("AC-2 ví dụ gần với tình tiết của truyện", () => {
  it("chọn ba ví dụ gần đề tài và chỉ giữ hai dòng đầu có nội dung", () => {
    const examples = ["Phẫu thuật", "Sổ đỏ", "Dãy trọ", "Gặp lại chồng cũ"].map(title => ({
      title, description: "Mở đầu\n\nDòng hai\nNội dung bên dưới",
    }));
    const playbook = { ...fixturePlaybook, examples };
    const nearest = nearestLifeMetaExamples({ playbook, topic: "Vợ gặp lại chồng cũ sau mười năm" });
    expect(nearest).toHaveLength(3);
    expect(nearest[0]).toEqual({ title: "Gặp lại chồng cũ", description: "Mở đầu\nDòng hai" });
  });
});

const { settings } = vi.hoisted(() => ({ settings: vi.fn() }));
vi.mock("@/db", () => ({ db: () => ({ select: () => ({ from: () => ({ where: settings }) }) }) }));
vi.mock("../../../scripts/prompts-private-file", () => {
  throw new Error("Runtime không được nạp bộ đọc file private");
});

it("chọn bản học trước mặc định dù DB trả mặc định trước", async () => {
  const learned = { ...fixturePlaybook, titleRules: "Quy tắc đã học" };
  settings.mockResolvedValue([{ key: "life_meta_playbook_default_v1", value: fixturePlaybook }, { key: "life_meta_playbook_v1", value: learned }]);
  await expect(getLifeMetaPlaybook()).resolves.toEqual(learned);
});

it("báo key của bản seed sai schema dù bản học hợp lệ", async () => {
  settings.mockResolvedValue([
    { key: "life_meta_playbook_v1", value: fixturePlaybook },
    { key: "life_meta_playbook_default_v1", value: { ...fixturePlaybook, version: 0 } },
  ]);
  await expect(getLifeMetaPlaybook()).rejects.toThrow(/life_meta_playbook_default_v1/);
});

it("dùng bản mặc định trong DB khi chưa có bản học", async () => {
  settings.mockResolvedValue([{ key: "life_meta_playbook_default_v1", value: fixturePlaybook }]);
  await expect(getLifeMetaPlaybook()).resolves.toEqual(fixturePlaybook);
});

it("thiếu cả hai bản thì báo key và lệnh seed", async () => {
  settings.mockResolvedValue([]);
  await expect(getLifeMetaPlaybook()).rejects.toThrow(/life_meta_playbook_default_v1.*pnpm prompts:seed/);
});

it("file public của story không chứa ID nguồn YouTube", () => {
  const paths = execFileSync("git", ["ls-files", "-z", "--", "src/lib/story"], { encoding: "utf8" }).split("\0").filter(Boolean);
  const contextualId = /(?:youtu\.be\/|[?&]v=|\/vi\/|\b(?:videoId|video_id)["']?\s*[:=]\s*["']|\bYouTube\s+)[\w-]{11}(?![\w-])/i;
  const quotedId = /(["'`])(?=[\w-]*(?:\d|[A-Z][\w-]*[A-Z][\w-]*[A-Z]))(?=[\w-]*[a-z])[\w-]{11}\1/;
  const leaks = paths.filter(path => {
    const source = readFileSync(path, "utf8");
    return contextualId.test(source) || quotedId.test(source);
  });
  expect(leaks).toEqual([]);
});
