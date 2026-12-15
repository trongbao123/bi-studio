import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { cpuReviewSettings } from "./qc-cpu";

/** Chạy trình QC có sẵn trên runner. */
const runWorker = promisify(execFile);
/** Đổi ngân sách từ mili giây sang giây cho GNU timeout. */
const MS_PER_SECOND = 1000;
/** Chặn chuyển hướng ra ngoài CDN đã kiểm. */
const REDIRECT_POLICY: RequestRedirect = "manual";
/** Thời gian chờ tối đa cho một lần tải thumbnail. */
const HTTP_TIMEOUT_MS = 30_000;
/** Điểm vào dùng chung cho Qwen và projector của QC CPU. */
const QC_SCRIPT = "scripts/qc-cpu.sh";
/** Bốn đặc điểm nhìn thấy được của từng ảnh nguồn. */
const THUMBNAIL_INSTRUCTIONS = "Describe only what is visible: layout and face size, dominant colors and contrast, facial emotion, lettering size/outline/placement and any readable number. Use short English phrases. Report unclear when unreadable.";
/** Một quan sát thị giác phải có nội dung. */
const textField = z.string().trim().min(1);
/** Bốn quan sát độc lập do Qwen trả về. */
const observationSchema = z.object({ layout: textField, colors: textField, emotion: textField, lettering: textField });
/** Đối chiếu id và đường dẫn để chỉ đọc ảnh thật của video. */
type ThumbnailSource = {
  /** Mã video gốc trên YouTube. */
  id: string;
  /** Đường dẫn ảnh do yt-dlp thu được. */
  thumbnailUrl: string;
};

/** Chỉ nhận CDN YouTube và đường dẫn chứa đúng id đã thu. */
function youtubeThumbnail({ id, thumbnailUrl }: ThumbnailSource): URL {
  const url = new URL(thumbnailUrl);
  const validHost = /^i\d*\.ytimg\.com$/.test(url.hostname);
  const sourcePath = url.pathname.split("/");
  const validPath = ["vi", "vi_webp"].includes(sourcePath[1]) && sourcePath[2] === id;
  const allowsSource = url.protocol === "https:" && validHost && validPath;
  const customAuthority = [url.port, url.username, url.password].some(Boolean);
  if (!allowsSource || customAuthority) {
    throw new Error(`URL thumbnail không khớp video gốc ${id}.`);
  }

  return url;
}

/** Ảnh nguồn đã qua xác minh và thư mục tạm của một phiên QC. */
type ThumbnailDownload = {
  /** Danh sách video cần quan sát. */
  sources: readonly ThumbnailSource[];
  /** Thư mục tạm thuộc quyền sở hữu của phiên QC. */
  directory: string;
};

/** Tải ảnh đúng id và lưu trong thư mục tạm trước khi khởi động model. */
async function downloadRivalThumbnails({ sources, directory }: ThumbnailDownload) {
  const thumbnails = [];
  for (const source of sources) {
    const url = youtubeThumbnail(source);
    const thumbnailResponse = await fetch(url, { redirect: REDIRECT_POLICY, signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
    if (!thumbnailResponse.ok) {
      throw new Error(`Thumbnail ${source.id}: HTTP ${thumbnailResponse.status}.`);
    }

    const file = path.join(directory, source.id);
    await writeFile(file, Buffer.from(await thumbnailResponse.arrayBuffer()));
    thumbnails.push({ id: source.id, file });
  }

  return thumbnails;
}

/** Chạy chung một phiên Qwen QC cho lô ảnh, kiểm đủ id trước khi ghi bản học. */
export async function inspectRivalThumbnails(sources: readonly ThumbnailSource[]) {
  const directory = await mkdtemp(path.join(tmpdir(), "life-rival-images-"));
  const manifest = path.join(directory, "input.json");
  const observationFile = path.join(directory, "observations.json");
  try {
    const thumbnails = await downloadRivalThumbnails({ sources, directory });
    await writeFile(manifest, JSON.stringify({ thumbnails, prompt: THUMBNAIL_INSTRUCTIONS }));
    const budget = cpuReviewSettings().remainingMs;
    const args = [QC_SCRIPT, manifest, observationFile, "thumbnails"];
    if (process.platform === "linux") {
      await runWorker("timeout", ["--kill-after=5s", `${budget / MS_PER_SECOND}s`, "bash", ...args]);
    } else {
      await runWorker("bash", args, { timeout: budget });
    }
    const report = await readFile(observationFile, "utf8");
    const parsedReport = JSON.parse(report);
    const observations = z.record(z.string(), observationSchema).parse(parsedReport);
    for (const { id } of sources) {
      if (!observations[id]) {
        throw new Error(`Qwen chưa trả kết quả cho thumbnail ${id}.`);
      }
    }
    return observations;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
