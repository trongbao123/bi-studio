// Spike QC AI trên Kaggle: ghép các cửa sổ thật của một video (+ một cửa sổ chèn lỗi cố ý) thành 1 file, chạy `reviewWindowsOnKaggle`, in điểm/lỗi.
// Dùng: DATABASE_URL=… KAGGLE_*=… tsx scripts/qc-kaggle-spike.mts <video.mp4> <videoId> <spec.json>
//   spec.json: [{ "from": 0, "to": 600, "cuesFrom": 0, "cuesShift": 0 }, …] — cửa sổ trong file ghép; cue lấy từ videos.meta.exportCaptions
//   của <videoId> ở khoảng [cuesFrom, cuesFrom+to-from), dời về đầu cửa sổ rồi cộng cuesShift (giả lập phụ đề lệch tiếng).
import { readFile, writeFile } from "node:fs/promises";
import postgres from "postgres";
import { reviewWindowsOnKaggle } from "../pipeline/qc-kaggle";
import type { Cue } from "../pipeline/text";

const MS_PER_SECOND = 1000;
type Spec = { from: number; to: number; cuesFrom: number; cuesShift: number };

const [file, videoId, specFile] = process.argv.slice(2);
const spec = JSON.parse(await readFile(specFile, "utf8")) as Spec[];
const sql = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, ssl: "require", connect_timeout: 20 });
const [row] = await sql`select meta->'exportCaptions'->'cues' as cues from videos where id = ${Number(videoId)}`;
await sql.end();
const source = (row?.cues ?? []) as Cue[];
const cues = spec.flatMap(({ from, to, cuesFrom, cuesShift }) =>
  source.filter((cue) => cue.end > cuesFrom && cue.start < cuesFrom + (to - from)).map((cue) => ({ ...cue, start: cue.start - cuesFrom + from + cuesShift, end: cue.end - cuesFrom + from + cuesShift })));
const windows = spec.map(({ from, to }) => ({ from, to }));
const started = Date.now();
const verdicts = await reviewWindowsOnKaggle({ file, windows, context: "Kênh truyện đời thường tiếng Việt, ảnh minh hoạ tĩnh + giọng đọc + phụ đề trắng dưới khung hình.", cues });
const out = windows.map((window) => ({ window, verdict: verdicts.get(window) ?? null }));
await writeFile("/tmp/qcspike/out.json", JSON.stringify({ wallSeconds: Math.round((Date.now() - started) / MS_PER_SECOND), out }, null, 1));
for (const { window, verdict } of out) console.log(window, JSON.stringify(verdict?.scores), `issues=${verdict?.issues.length}`);
