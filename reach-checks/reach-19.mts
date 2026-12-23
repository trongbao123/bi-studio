import { isRenderBlocked, needsWebMetadata } from "@/lib/web-text/candidate";
import { databaseWebTextStore } from "@/lib/web-text/store";

/** Mã thoát khi có video vào được hàng việc chữ. */
const EXIT_REACHED = 0;

/** Mã thoát khi chưa video nào vào được. */
const EXIT_EMPTY = 1;

/** Công tắc đang lưu. */
const isEnabled = await databaseWebTextStore.isEnabled();
/** Video chuyện đời đang xếp hàng. */
const candidates = await databaseWebTextStore.listCandidates();
/** Bản ghi việc đã có. */
const candidateIds = candidates.map((candidate) => candidate.videoId);
/** Bản ghi của đúng các video đó. */
const records = await databaseWebTextStore.listRecords(candidateIds);
/** Video đủ điều kiện theo đúng predicate của hàng việc. */
const wanted = candidates.filter((candidate) => needsWebMetadata(candidate, records.find((record) => record.videoId === candidate.videoId) ?? null));
/** Lời kể của các video đủ điều kiện, để loại chương bị chặn. */
const wantedIds = wanted.map((candidate) => candidate.videoId);
/** Chỉ đọc truyện khi có video cần xét. */
const stories = wantedIds.length ? await databaseWebTextStore.loadStories(wantedIds) : new Map<number, string>();
/** Video sẽ vào hàng nếu công tắc bật. */
const eligible = wanted.filter((candidate) => !isRenderBlocked(candidate, stories.get(candidate.videoId) ?? ""));
/** Video vào hàng ở trạng thái công tắc hiện tại. */
const reached = isEnabled ? eligible.length : 0;

console.log(`SWITCH=${isEnabled ? "on" : "off"} ELIGIBLE_IF_ON=${eligible.length}`);
console.log(`REACH_COUNT=${reached} TOTAL=${candidates.length} SOURCE=prod-ro`);
/** Mã thoát theo kết quả đếm. */
const exitCode = reached > 0 ? EXIT_REACHED : EXIT_EMPTY;

process.exit(exitCode);
