import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { queueVideo } from "@/lib/story/videos";
import { episodeKey } from "./episode-files";
import { claimVideo, failUnclaimedVideo, failVideo, finishVideo, releaseVideo, reportStage, type FinishedEpisode } from "./video-state";

const TEST_DATABASE_URL = process.env.FOOTBALL_TEST_DATABASE_URL;
const ADMIN_URL = TEST_DATABASE_URL ?? "postgres://127.0.0.1/khong-dung";
const TEST_DATABASE = `detective_state_${Math.random().toString(36).slice(2, 10)}`;
if (!TEST_DATABASE_URL) {
  console.info("SKIP video-state.postgres.test: đặt FOOTBALL_TEST_DATABASE_URL trỏ Postgres tạm ở localhost.");
}

const fake = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/db", () => ({ db: () => fake.db }));

const CONTENT = "# 1. MỞ ĐẦU\nMột câu.";
const FIRST_RUN = "https://github.com/x/y/actions/runs/1";
const SECOND_RUN = "https://github.com/x/y/actions/runs/2";
const EPISODE: FinishedEpisode = {
  key: episodeKey(CONTENT), durationSec: 3645, assets: { "long.mp4": 11, "thumbnail.jpg": 12 }, warnings: ["Khúc 012 ở 01:20 nên nghe lại"],
  copy: { title: "Ai giết?", description: "Nhạc: Kevin MacLeod.", tags: ["trinh thám"] },
};

let client: ReturnType<typeof postgres>;
let videoId = 0;
const readVideo = async () => {
  const [row] = await client`select * from videos where id = ${videoId}`;

  return row;
};
const createVideo = async ({ status = "queued", channel = "trinh-tham", chapterStatus = "approved" } = {}) => {
  const genre = channel === "trinh-tham" ? "Trinh thám" : "Chuyện đời";
  const [owner] = await client`insert into series (title, genre, channel, premise, bible) values ('Bộ', ${genre}, ${channel}, '', '') returning id`;
  const [chapter] = await client`insert into chapters (series_id, number, title, outline, content, status) values (${owner.id}, 1, 'Tập 1', '', ${CONTENT}, ${chapterStatus}::chapter_status) returning id`;
  const [video] = await client`insert into videos (chapter_id, status) values (${chapter.id}, ${status}) returning id`;
  videoId = video.id;
};
const claim = (runUrl = FIRST_RUN) => claimVideo({ videoId, runUrl });

describe.skipIf(!TEST_DATABASE_URL)("trạng thái video trinh thám trên Postgres thật", () => {
  beforeAll(async () => {
    const address = new URL(ADMIN_URL);
    if (!["localhost", "127.0.0.1"].includes(address.hostname)) throw new Error("Chỉ chạy trên Postgres localhost.");
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`create database ${TEST_DATABASE}`);
    await admin.end();
    address.pathname = `/${TEST_DATABASE}`;
    client = postgres(address.href, { max: 4, prepare: false, onnotice: () => undefined });
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
    for (const { tag } of journal.entries) {
      const migration = await readFile(`drizzle/${tag}.sql`, "utf8");
      for (const statement of migration.split("--> statement-breakpoint").filter((part) => part.trim())) {
        await client.unsafe(statement);
      }
    }
    fake.db = drizzle(client, { schema });
  }, 120_000);

  afterAll(async () => {
    await client?.end();
    const admin = postgres(ADMIN_URL, { max: 1, prepare: false });
    await admin.unsafe(`drop database ${TEST_DATABASE} with (force)`);
    await admin.end();
  });

  beforeEach(async () => {
    await client`delete from series`;
    await createVideo();
  });

  it("nhận việc trả lời và khoá, ghi lượt chạy", async () => {
    expect(await claim()).toEqual({ title: "Tập 1", content: CONTENT, key: EPISODE.key });
    expect(await readVideo()).toMatchObject({ status: "rendering", run_url: FIRST_RUN, error: null });
  });

  it.each(["failed", "ready", "awaiting_approval", "held", "published"])("không nhận video đang %s", async (status) => {
    await client`update videos set status = ${status} where id = ${videoId}`;

    expect(await claim()).toBeNull();
    expect(await readVideo()).toMatchObject({ status, run_url: null });
  });

  it("không nhận video kênh khác, chương chưa duyệt, video đã lên YouTube hay đang tải lên", async () => {
    await createVideo({ channel: "chuyen-doi" });
    expect(await claim()).toBeNull();

    await createVideo({ chapterStatus: "draft" });
    expect(await claim()).toBeNull();

    await createVideo();
    await client`update videos set youtube_video_id = 'yt1' where id = ${videoId}`;
    expect(await claim()).toBeNull();

    await createVideo();
    await client`update videos set upload_status = 'uploading' where id = ${videoId}`;
    expect(await claim()).toBeNull();
  });

  it("lượt cũ ghi muộn không đụng được lượt mới", async () => {
    await claim();
    await claim(SECOND_RUN);
    await reportStage({ videoId, runUrl: FIRST_RUN, stage: "voice", state: "done" });
    await failVideo({ videoId, runUrl: FIRST_RUN, step: "Thu giọng", reason: "muộn" });
    await expect(finishVideo({ videoId, runUrl: FIRST_RUN, episode: EPISODE })).rejects.toThrow("lượt chạy");

    expect(await readVideo()).toMatchObject({ status: "rendering", run_url: SECOND_RUN, error: null, progress: { steps: {} } });
  });

  it("mỗi bước ghi riêng, không xoá bước trước", async () => {
    await claim();
    await reportStage({ videoId, runUrl: FIRST_RUN, stage: "plan", state: "done" });
    await reportStage({ videoId, runUrl: FIRST_RUN, stage: "voice", state: "run", note: "406 khúc" });

    const { progress } = await readVideo();
    expect(progress.steps.agent.state).toBe("done");
    expect(progress.steps.tts.state).toBe("run");
    expect(progress.steps.tts.log.at(-1).text).toBe("406 khúc");
  });

  it("AC-5: hỏng thì failed kèm tên bước, lý do và cách chạy tiếp", async () => {
    await claim();
    await reportStage({ videoId, runUrl: FIRST_RUN, stage: "voice", state: "run" });
    await failVideo({ videoId, runUrl: FIRST_RUN, step: "Thu giọng", reason: "không cài được VieNeu" });

    const video = await readVideo();
    expect(video.status).toBe("failed");
    expect(video.error).toContain("Thu giọng: không cài được VieNeu");
    expect(video.error).toContain("Duyệt lại");
    expect(video.progress.steps.tts.state).toBe("error");
  });

  it("hỏng trước khi nhận việc vẫn báo lên web", async () => {
    await failUnclaimedVideo({ videoId, step: "Chuẩn bị máy", reason: "không cài được gói" });

    expect(await readVideo()).toMatchObject({ status: "failed" });
  });

  it("lượt cũ báo hỏng muộn không đụng video đã xếp lại", async () => {
    await claim();
    await client`update videos set status = 'queued' where id = ${videoId}`;
    await failVideo({ videoId, runUrl: FIRST_RUN, step: "Thu giọng", reason: "muộn" });

    expect(await readVideo()).toMatchObject({ status: "queued", error: null });
  });

  it("AC-8: trả về chờ cho lượt hai nhận, lượt hai chết sớm vẫn báo hỏng được", async () => {
    await claim();

    expect(await releaseVideo({ videoId, runUrl: FIRST_RUN })).toBe(true);
    expect(await readVideo()).toMatchObject({ status: "queued" });

    await failUnclaimedVideo({ videoId, step: "Chuẩn bị máy", reason: "không cài được gói" });
    expect(await readVideo()).toMatchObject({ status: "failed" });
  });

  it("lượt một đã tự báo hỏng vẫn trả về chờ, giữ lý do tới khi lượt hai nhận", async () => {
    await claim();
    await failVideo({ videoId, runUrl: FIRST_RUN, step: "Chia cảnh", reason: "AI lỗi" });

    expect(await releaseVideo({ videoId, runUrl: FIRST_RUN })).toBe(true);
    expect((await readVideo()).error).toContain("AI lỗi");

    await claim(SECOND_RUN);
    expect(await readVideo()).toMatchObject({ status: "rendering", run_url: SECOND_RUN, error: null });
  });

  it("lượt một chết trước lúc nhận vẫn được gọi lại", async () => {
    expect(await releaseVideo({ videoId, runUrl: FIRST_RUN })).toBe(true);
  });

  it.each(["failed", "awaiting_approval", "published"])("không trả về chờ khi video đang %s", async (status) => {
    await client`update videos set status = ${status} where id = ${videoId}`;

    expect(await releaseVideo({ videoId, runUrl: FIRST_RUN })).toBe(false);
    expect(await readVideo()).toMatchObject({ status });
  });

  it("không trả về chờ video kênh khác", async () => {
    await createVideo({ channel: "chuyen-doi" });

    expect(await releaseVideo({ videoId, runUrl: FIRST_RUN })).toBe(false);
  });

  it("không giành lại video của lượt khác", async () => {
    await claim(SECOND_RUN);

    expect(await releaseVideo({ videoId, runUrl: FIRST_RUN })).toBe(false);
    expect(await readVideo()).toMatchObject({ status: "rendering", run_url: SECOND_RUN });
  });

  it("hỏng lúc chuẩn bị máy không đụng video đang tải lên hoặc đã lên YouTube", async () => {
    await client`update videos set upload_status = 'uploading' where id = ${videoId}`;
    await failUnclaimedVideo({ videoId, step: "Chuẩn bị máy", reason: "x" });
    expect(await readVideo()).toMatchObject({ status: "queued" });

    await client`update videos set upload_status = 'none', youtube_video_id = 'yt1' where id = ${videoId}`;
    await failUnclaimedVideo({ videoId, step: "Chuẩn bị máy", reason: "x" });
    expect(await readVideo()).toMatchObject({ status: "queued" });
  });

  it("AC-7: xong thì chờ duyệt, không đăng", async () => {
    await claim();
    await finishVideo({ videoId, runUrl: FIRST_RUN, episode: EPISODE });

    const video = await readVideo();
    expect(video).toMatchObject({ status: "awaiting_approval", assets: EPISODE.assets, duration_sec: 3645, youtube_video_id: null, upload_status: "none", error: null });
    expect(video.meta).toMatchObject(EPISODE.copy);
    expect(video.qc.decision).toBe("approval");
    expect(video.progress.steps.video.warning).toContain("Khúc 012");
  });

  it("hỏng lúc chuẩn bị máy không đụng video kênh khác", async () => {
    await createVideo({ channel: "chuyen-doi" });
    await failUnclaimedVideo({ videoId, step: "Chuẩn bị máy", reason: "không cài được gói" });

    expect(await readVideo()).toMatchObject({ status: "queued", error: null });
  });

  it.each([["failed", "queued"], ["queued", "queued"], ["awaiting_approval", "awaiting_approval"], ["rendering", "rendering"]])("duyệt lại video %s thì thành %s", async (status, expected) => {
    vi.stubEnv("GITHUB_ACTIONS", "");
    vi.stubEnv("GH_REPO", "test/repo");
    vi.stubEnv("GH_TOKEN", "fixture-token");
    const dispatch = vi.fn().mockImplementation(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", dispatch);
    await client`update videos set status = ${status}, error = 'lỗi cũ', updated_at = now() where id = ${videoId}`;
    const { chapter_id: chapterId } = await readVideo();

    expect(await queueVideo(chapterId, { ownerApproval: true })).toBe(videoId);

    const resumed = expected === "queued";
    expect(await readVideo()).toMatchObject({ status: expected, error: resumed ? null : "lỗi cũ" });
    expect(dispatch).toHaveBeenCalledTimes(resumed ? 1 : 0);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("chữ đổi giữa chừng thì không nhận bản dựng", async () => {
    await claim();
    await client`update chapters set content = content || ' Thêm.'`;

    await expect(finishVideo({ videoId, runUrl: FIRST_RUN, episode: EPISODE })).rejects.toThrow("chữ đã đổi");
    expect(await readVideo()).toMatchObject({ status: "rendering" });
  });

  it("chương bị rút duyệt giữa chừng thì không nhận bản dựng", async () => {
    await claim();
    await client`update chapters set status = 'draft'`;

    await expect(finishVideo({ videoId, runUrl: FIRST_RUN, episode: EPISODE })).rejects.toThrow("bỏ duyệt");
    expect(await readVideo()).toMatchObject({ status: "rendering" });
  });
});
