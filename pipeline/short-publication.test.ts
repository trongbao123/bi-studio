import { readFile, writeFile } from "node:fs/promises";
import { beforeEach, expect, it, vi } from "vitest";
import { publishReviewedShort } from "./short-publication";

const mock = vi.hoisted(() => ({
  download: vi.fn(), review: vi.fn(), returning: vi.fn(), set: vi.fn(),
}));
vi.mock("./release", () => ({ downloadReleaseAsset: mock.download }));
vi.mock("./ffmpeg", () => ({ duration: () => 20 }));
vi.mock("./crew/revision", () => ({ reviewFinalExport: mock.review, videoQcFromRevision: (qc: unknown) => qc }));
vi.mock("@/db", () => ({ db: () => ({ update: () => ({
  set: (...args: unknown[]) => { mock.set(...args); return { where: () => ({ returning: mock.returning }) }; },
}) }) }));
vi.mock("@/lib/crew/publish-policy", () => ({ publishPolicy: () => "hybrid" }));
vi.mock("@/lib/crew/qc-score", () => ({ loadQcThresholds: () => ({ pass: 90 }) }));

const passing = { machinePass: true, editorialFloor: 94, score: 96, aiCoverage: 1, decision: "publish", issues: [], machineProblems: [] };
const request = { videoId: 1, assetId: 83, channel: "lich-su", title: "Short", script: "Lời đọc" };

beforeEach(() => {
  vi.resetAllMocks();
  mock.download.mockImplementation(async (id, file) => writeFile(file, String(id)));
  mock.returning.mockResolvedValue([{ id: 1 }]);
});

it("uploads exactly the cached release bytes that the reviewer watched", async () => {
  let inspectedFile: string | undefined;
  mock.review.mockImplementation(async ({ file }) => {
    expect(await readFile(file, "utf8")).toBe("83");
    inspectedFile = file;
    return passing;
  });
  const upload = vi.fn(async (file: string) => {
    expect(file).toBe(inspectedFile);
    expect(await readFile(file, "utf8")).toBe("83");
    return "yt-id";
  });
  expect(await publishReviewedShort({ ...request, upload })).toBe("yt-id");
  expect(mock.set).toHaveBeenCalled();
});

it.each([{ ...passing, aiCoverage: 0 }, { ...passing, decision: "approval" }])("holds the Short if its own QC is incomplete or awaits approval", async (qc) => {
  mock.review.mockResolvedValue(qc);
  const upload = vi.fn();
  await expect(publishReviewedShort({ ...request, upload })).rejects.toThrow();
  expect(mock.set).toHaveBeenCalledOnce();
  expect(upload).not.toHaveBeenCalled();
});

it("blocks a stale asset replaced during QC", async () => {
  mock.returning.mockResolvedValueOnce([]);
  mock.review.mockResolvedValue(passing);
  const upload = vi.fn();
  await expect(publishReviewedShort({ ...request, upload })).rejects.toThrow(/đã thay đổi/);
  expect(upload).not.toHaveBeenCalled();
});
