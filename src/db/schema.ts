import { LIFE_ELDER_REWRITE_CHAPTER_COLUMN } from "@/lib/story/constants/life-elder-rewrite.constant";
import { LifeElderRewriteState } from "@/lib/story/enums/LifeElderRewriteState.enum";
import type { LifeElderProfile } from "@/lib/story/life-elder";
import type { CoverAuditOutcome } from "@/lib/detective/CoverAuditOutcome.enum";
import type { EpisodeCover } from "../../pipeline/detective/episode-copy";
import { RadioClipSource } from "@/lib/enums/RadioClipSource.enum";
import type { RadioEditorChange } from "@/lib/radio-editor/storage-types";
import { sql } from "drizzle-orm";
import type { RadioTimeline } from "@/lib/radio-editor/types";
import type { StoryboardIndex } from "@/lib/storyboard/storyboard.types";
import type { RadioScene } from "../../pipeline/enums/RadioScene.enum";
import { RadioImportStatus } from "@/lib/radio-library-types";
import type { VisualFormat } from "@/lib/story/enums/VisualFormat.enum";
import type { ManualEditLease } from "@/lib/crew/manual-edit-lease";
import { bigint, boolean, check, date, doublePrecision, index, integer, jsonb, pgEnum, pgTable, serial, text, timestamp, unique } from "drizzle-orm/pg-core";
import type { CrewRoleId } from "@/lib/crew/roster";
import type { VideoProgress } from "@/lib/flow/progress";
import type { Dossier, FactIssue } from "@/lib/story/history-types";
import type { OpeningStyle } from "@/lib/story/enums/OpeningStyle.enum";
import type { LifeElderCopyEvidence } from "@/lib/story/life-elder-review-copy";
import type { LifeStoryBible } from "@/lib/story/life-bible";
import type { LifePublicationAuditScope } from "@/lib/story/enums/LifePublicationAuditScope.enum";
import type { QcDecision } from "@/lib/crew/qc-score";
import type { QcCriterion, QcIssue } from "@/lib/crew/qc-types";

/** Trạng thái một lượt làm việc trong `crew_jobs` — `returned` = bị vai sau trả về (spec §6). */
export type CrewJobStatus = "queued" | "running" | "done" | "returned" | "failed" | "skipped";

/** Trạng thái một quy tắc trong Sổ kinh nghiệm (`crew_lessons`) — spec §9. */
export type CrewLessonStatus = "trial" | "active" | "retired";

/** Số đo retention/CTR trước–sau để đánh giá quy tắc trial — khoá tự do vì mỗi vai so số liệu khác nhau. */
export type CrewLessonMetric = Record<string, number>;

export const chapterStatus = pgEnum("chapter_status", ["outline", "draft", "approved"]);
/**
 * Cổng mở đầu/kịch bản (LIFE-OPENING-GATE, AC-1..AC-4) — thực thi luật cấm `life.ts` đã có nhưng trước đây
 * không chặn gì: "pending" = bỏ qua chấm vì giới hạn 300s/lượt trên Vercel, lượt daily (GitHub) kế tiếp phải
 * chấm bù (`regradeOpeningGate`) TRƯỚC khi chương đủ điều kiện dựng; "blocked" = đã chấm nhưng còn trượt (luật
 * mở đầu hết lượt sửa, Critic dưới ngưỡng hết vòng, hoặc biên tập viên AI lỗi — không bao giờ coi là đạt) →
 * không tự dựng, báo Telegram, chờ chủ kênh xem và duyệt tay. Không có giá trị (null) = đạt, không chặn.
 */
export type OpeningGateStatus = "pending" | "blocked";
/** `notifiedStuck` (review round 2, minor): đã báo Telegram một lần về việc bộ/chương đứng vì cổng này — tránh
 * gửi lại mỗi lượt daily khi vẫn còn đứng vì CÙNG một cổng; mất đi ngay khi `status` đổi (chấm lại thành đạt/
 * trượt khác, hoặc chủ kênh sửa tay reset về "pending" mới) nên không bao giờ che một cổng MỚI. */
export type OpeningGateState = { status: OpeningGateStatus; reason: string | null; notifiedStuck?: boolean };
/** `awaiting_approval` = QC xong, chờ chủ kênh bấm "Duyệt đăng" (chính sách `hybrid`/`approve`, §8.4); `held`
 * = QC giữ lại sau khi hết vòng sửa hoặc bị loại (`reject` không có status riêng, gộp vào đây kèm lý do ở
 * `videos.qc`/`videos.error`) — thay cho cách tạm Task 11 mượn `failed` + tiền tố "QC:" trong `videos.error`. */
export const videoStatus = pgEnum("video_status", ["queued", "rendering", "ready", "failed", "published", "awaiting_approval", "held"]);

/** Kết quả QC đã lưu lại của một video (`videos.qc`, §8.4) — ảnh chụp `QcRevisionResult` (`pipeline/crew/revision.ts`)
 * tại vòng sửa CUỐI, đủ để Studio hiện điểm/tiêu chí/lỗi mà không cần đọc lại `crew_jobs`. */
export type VideoQc = {
  machinePass?: boolean;
  editorialFloor?: number;
  sourceAssetId?: number;
  issueTimebase?: "export";
  score: number | null;
  decision: QcDecision;
  byCriterion: Record<QcCriterion, number | null>;
  aiCoverage: number;
  /** Phạm vi QC AI đã chọn chấm, [từ giây, đến giây] theo bản xuất: `aiCoverage` tính trên tập này (video dài chỉ chấm 10 phút đầu + mẫu giữa/cuối), không phải toàn video. Vắng = chấm toàn bộ. */
  sampledWindows?: [number, number][];
  /** Engine cuối cùng xử lý lô cửa sổ của bản xuất được giữ lại. */
  engine?: "cpu" | "kaggle";
  /** Có cửa sổ chưa được chấm vì hết ngân sách CPU. */
  cpuBudgetExhausted?: true;
  /** Nguyên nhân hạ tầng khi QC AI không chấm đủ cửa sổ. */
  aiUnavailable?: "quota" | "cpu" | "kaggle" | "infrastructure" | "disabled";
  rounds: number;
  issues: QcIssue[];
  /** Chủ kênh đã xem và duyệt đè dù QC AI giữ lại (điểm thấp/lỗi nội dung) — chỉ hợp lệ cùng `decision: "publish"` và đúng `sourceAssetId`. */
  ownerOverride?: true;
};

export const series = pgTable("series", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  genre: text("genre").notNull(),
  premise: text("premise").notNull(),
  /** Story bible: nhân vật, hệ thống cảnh giới, thế lực, bối cảnh — nguồn sự thật cho mọi chương. */
  bible: text("bible").notNull(),
  /** Giọng văn mong muốn, ví dụ "kể ngôi thứ ba, nhịp nhanh, nhiều cao trào". */
  style: text("style").notNull().default(""),
  targetWords: integer("target_words").notNull().default(4000),
  /** Mỗi sáng GitHub Actions tự viết 1 chương mới. */
  autopilot: boolean("autopilot").notNull().default(false),
  /** Tự duyệt chương AI viết và render luôn — bỏ bước người đọc duyệt (rủi ro chất lượng). */
  autoApprove: boolean("auto_approve").notNull().default(false),
  /** Số chương tối đa autopilot viết mỗi ngày (còn bị chặn bởi quota free). */
  chaptersPerDay: integer("chapters_per_day").notNull().default(2),
  /** > 0 = chế độ "tập dài mỗi ngày": số chương ghép thành 1 tập (video chương chỉ render nội bộ, không đăng lẻ). 0 = đăng từng chương. */
  episodeChapters: integer("episode_chapters").notNull().default(0),
  /** Chỉ dẫn giọng đọc cho TTS. */
  /** Giọng Gemini TTS — chỉnh trên node Giọng đọc, áp dụng từ lần render sau. */
  ttsVoice: text("tts_voice").notNull().default("Algenib"),
  makeShort: boolean("make_short").notNull().default(true),
  /** Render xong thì tự upload + lên lịch trên YouTube (cần kết nối YouTube). Mặc định tắt: chủ kênh tự duyệt và tự đẩy video (14/12/2026). */
  autoPublish: boolean("auto_publish").notNull().default(false),
  /** Kênh YouTube đăng bộ này: "main" = kênh gốc, khác = khoá kênh phụ (token ở app_settings "youtube:<khoá>"). */
  channel: text("channel").notNull().default("main"),
  voiceStyle: text("voice_style").notNull().default("giọng nam trầm, kể chuyện kiếm hiệp cổ trang, nhịp vừa, nhấn nhá ở đoạn cao trào"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const chapters = pgTable(
  "chapters",
  {
    id: serial("id").primaryKey(),
    seriesId: integer("series_id")
      .notNull()
      .references(() => series.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    outline: text("outline").notNull(),
    content: text("content").notNull().default(""),
    /** Tóm tắt ngắn sau khi viết — đưa vào prompt các chương sau để giữ mạch truyện. */
    summary: text("summary").notNull().default(""),
    status: chapterStatus("status").notNull().default("outline"),
    /** Kênh lịch sử: hồ sơ tư liệu (Wikipedia) gom trước khi viết — kịch bản chỉ được dùng chi tiết trong này. */
    dossier: jsonb("dossier").$type<Dossier | null>(),
    /** Kênh lịch sử: lỗi sự thật còn lại sau soát — có giá trị = "chờ sửa", lượt viết tự động bỏ qua đề tài này. */
    factIssues: jsonb("fact_issues").$type<FactIssue[] | null>(),
    /** Kiểu vào truyện đã qua cổng Writer; chương chưa phân loại để trống. */
    openingStyle: text("opening_style").$type<OpeningStyle>(),
    /** Cổng mở đầu/kịch bản — xem `OpeningGateState`. */
    openingGate: jsonb("opening_gate").$type<OpeningGateState | null>(),
    /** Chuyện đời: hồ sơ truyện do Story Architect dựng một lần trước lượt viết đầu — null = chưa có/đã hết hiệu lực (xem `currentLifeBible`). */
    storyBible: jsonb("story_bible").$type<LifeStoryBible | null>(),
    /** Persisted narrator age, gender and elder audience topic; absent for legacy chapters. */
    elderProfile: jsonb("elder_profile").$type<LifeElderProfile | null>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [unique("chapters_series_number").on(t.seriesId, t.number)],
);

/** Owner instructions stay attached to their source chapter after a rewrite accepts them. */
export const chapterFeedback = pgTable("chapter_feedback", {
  id: serial("id").primaryKey(),
  chapterId: integer("chapter_id").notNull().references(() => chapters.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  usedAt: timestamp("used_at", { withTimezone: true }),
}, table => [
  index("chapter_feedback_history").on(table.chapterId, table.createdAt.desc(), table.id.desc()),
  check("chapter_feedback_body_length", sql`char_length(${table.body}) between 1 and 4000`),
]);

export type VideoMeta = {
  /** Dấu chuyện có thật: mã chuyện trên kệ và bài báo đã dùng; có thì không bao giờ tự đăng. */
  trueLife?: { key: string; sources: string[] };
  /** Dấu soát bìa trinh thám: đã soát nội dung nào, kết quả gì, bộ chữ bìa đang dùng. */
  coverAudit?: { fingerprint: string; outcome: CoverAuditOutcome; attempts: number; thumbnailId: number | null; cover?: EpisodeCover };
  /** Lý do chủ kênh bỏ bản tin bóng đá này; có thì không dựng lại, không đăng. */
  footballDropped?: string;
  /** Phiên bản của hợp đồng metadata truyện đời đã kiểm, vắng trên video cũ. */
  lifeMetadataVersion?: 1;
  /** Lúc hàng dựng đẩy job riêng cho video. */
  renderDispatchedAt?: string;
  /** Khung đăng đã đặt theo thứ tự hàng render song song. */
  renderQueuePublishAt?: string;
  renderPublicationPending?: boolean;
  renderAutoPublishAsset?: number;
  /** Bản dài bị giữ ngay khi chủ kênh yêu cầu xuất từ editor. */
  editorApprovalAssetId?: number;
  /** Chỉ approveVideo ghi ID bản dài mà chủ kênh đã xem. */
  editorApprovedAssetId?: number;
  /** Lúc chủ kênh duyệt chữ và thumbnail đang lưu (ISO); có thì dựng lại truyện đời phải giữ cả hai. */
  ownerCopyApprovedAt?: string;
  /** AI đã viết lại cả truyện theo góp ý sau bản dựng này; chữ duyệt cho truyện cũ hết hiệu lực. */
  ownerFeedbackSuperseded?: boolean;
  musicSources?: { asset: string; engine: "kaggle" | "cpu" | "library" }[];
  /** liferewrite đang viết lại truyện (chương tạm trống) — render hoãn nhận video. */
  slimRewriting?: boolean;
  /** Elder queue hold remains until the owner approves the completed rewrite. */
  elderRewriteState?: LifeElderRewriteState;
  /** Opening feedback retained for the owner reviewing this rewrite. */
  elderOpeningWarning?: string | null;
  /** Candidate public copy and the digest of its audited narration. */
  elderReviewCopy?: LifeElderCopyEvidence;
  /** Lúc truyện được viết lại bằng prompt gọn + Gemini Neon (8/12/2026). */
  slimRewriteAt?: string;
  manualEditLease?: ManualEditLease;
  /** Số lượt dựng liên tiếp không có giọng đọc (VieNeu hỏng); về 0 khi đọc được. */
  voiceFailStreak?: number;
  /** Hash of the chapter version explicitly accepted for CTA and age warnings. */
  editorialApproval?: string;
  /** Cảnh báo không chặn: chương có vẻ kể ngôi thứ nhất của nhân vật nữ; có khoá này nghĩa là chủ kênh đã được báo. */
  narratorMismatchWarning?: string;
  /** Source revision queued by the held-script editor, even without an override. */
  heldRevision?: string;
  title: string;
  description: string;
  tags: string[];
  shortTitle: string;
  shortDescription: string;
  /** vidIQ chấm tiêu đề lúc render (nếu có key): điểm tiêu đề đã chọn + các phương án. */
  /** keywords: từ khóa người xem tìm thật (vidIQ, VN), xếp theo điểm — dùng làm từ khóa chính khi chấm/sửa SEO. */
  seo?: { titleScore?: number | null; titleOptions?: { title: string; score: number | null }[]; keywords?: string[] };
  /** Có = đây là bản gộp nhiều chương (chapterId của row = chương cuối). videoIds: các video chương đã gộp. */
  /** episode = true: đây là "Tập N" của chế độ tập dài mỗi ngày (episodeNo = N); không có = bản gộp 5 chương cũ. */
  compilation?: { seriesId: number; from: number; to: number; videoIds: number[]; episode?: boolean; episodeNo?: number };
  /** Bộ kiểm chất lượng (qc.ts) yêu cầu render lại chương này từ đầu theo cách mới; xong thì tự xoá. */
  forceRerender?: boolean;
  /** Đã từng bị render lại do QC — lần trượt sau chỉ báo, không xếp hàng nữa. */
  qcRerendered?: boolean;
  /** Chủ kênh bấm "Trả lại" trên Studio (`returnVideo`, §8.4): ghi chú kèm — vòng sửa tới đọc để QC AI chú ý
   * đúng chỗ bị trả, không phải vòng sửa tự động như thường. Không spread lại vào `meta` khi render xong (vai
   * viết meta mới hoàn toàn mỗi lần dựng) nên tự rụng sau một lượt render, không cần dọn tay. */
  qcReturn?: { note: string; sourceAssetId?: number; lease?: string };
  /** Bản đang chạy trên YouTube (đồng bộ về): thumbnail thật (kể cả đổi tay trong Studio) và trạng thái public/private/unlisted. */
  yt?: { thumb: string | null; privacy: string | null };
  /** Tập ngày: lời đọc Short + dữ liệu đi kèm, giữ lại để bù Short sau nếu lúc dựng tập bị bỏ qua. */
  shortScript?: string;
  /** Mốc và ID nền do chính lượt xuất RADIO ghi cùng assetId. */
  radioTimeline?: RadioTimeline;
  /** Chỉ mục storyboard (ảnh lưới + đoạn) của video dài; chỉ dùng khi `sourceAssetId` khớp bản dài hiện tại. */
  storyboard?: StoryboardIndex;
  exportCaptions?: { assetId: number; cues: { start: number; end: number; text: string }[] };
  companionShort?: {
    tags?: string[];
    /** Video dài cũ đã công khai trước khi có QC bản xuất (pipeline/life-short-backfill.ts): bỏ cổng QC bản dài, Short vẫn QC riêng và có bình luận link bản dài. */
    legacyPublic?: boolean;
    sourceAssetId: number; youtubeId: string; claim?: string; startedAt?: string; retryAt?: string; error?: string;
    status: "queued" | "preparing" | "published" | "held" | "reconcile";
    clips?: {
      start: number; end: number; title: string; cues: { start: number; end: number; text: string }[];
      status: "queued" | "uploading" | "published" | "held" | "reconcile";
      assetId?: number; youtubeId?: string; error?: string;
      /** Giờ công khai đã hẹn khi tải lên (ISO); bản bù Short video cũ dùng để biết lúc nào đăng bình luận được. */
      publishAt?: string;
      /** Đã đăng bình luận link bản dài dưới Short này (chỉ bản bù video cũ). */
      commentedAt?: string;
      facebookReel?: { status: "queued" | "reconcile" | "scheduled"; id?: string; error?: string };
    }[];
  };
  /** Lỗi kiểm định metadata còn lại; có giá trị thì máy không được tự đăng, chỉ chủ kênh bấm Đăng. */
  metadataIssues?: string[];
  thumbnailText?: string;
  /** Câu chữ phương án A đã được kiểm cùng tiêu đề và nội dung truyện. */
  thumbnailTextConfront?: string;
  /** Câu chữ phương án C đã được kiểm cùng tiêu đề và nội dung truyện. */
  thumbnailTextReversal?: string;
  /** Phạm vi bản sao thực sự qua audit; thiếu scope tương ứng bộ metadata đầy đủ cũ. */
  lifePublicationAudit?: { status: "passed"; scope?: LifePublicationAuditScope };
  /** Tập ngày: điểm vidIQ của 3 thumbnail (a cận mặt, b đối đầu, c bùng nổ; null = không chấm được) và phương án đã đặt lên YouTube. */
  thumbScores?: { a?: number | null; b?: number | null; c?: number | null; chosen: "a" | "b" | "c" };
  characterLook?: string;
  /** Bộ máy đọc đã đọc video này (chọn lúc đọc giọng; không đổi khi render lại bằng bộ máy khác thì ghi đè). */
  /** Nhánh thử độ dài chuyện đời (phút): 60 | 90. */
  lengthVariant?: 60 | 90;
  ttsEngine?: "vieneu" | "ivoi" | "gemini";
  /** Short cắt cảnh từ một chương (row riêng, chapterId = chương nguồn): điểm vidIQ của tiêu đề, tập chứa chương. */
  shortClip?: { sourceChapterId: number; scoreTitle: number | null; episodeVideoId?: number };
  /** Tập ngày: tiến độ bù Short (attempts = số lần lỗi thật; gaveUp = bỏ cuộc; lastReason = lý do lần thử gần nhất). */
  shortBackfill?: { attempts: number; gaveUp?: boolean; done?: boolean; lastReason?: "quota" | "error"; lastError?: string };
  /** Đã tự đăng bình luận kêu gọi thích/chia sẻ/đăng ký (pipeline/comment.ts) — có rồi thì không đăng lại. */
  commentedAt?: string;
  /** Như trên nhưng cho Short của row này (Short phát sau video dài 2 tiếng nên bình luận cũng muộn hơn). */
  shortCommentedAt?: string;
  /** Đã lưu video lịch sử qua QC. Cần hoàn tất tiêu đề, ghi công và thumbnail trước khi duyệt đăng. */
  historyFinishPending?: boolean;
  /** Thời điểm UTC của lượt đang hoàn tất metadata, dùng để lấy lại việc sau crash. */
  historyFinishClaimedAt?: string;
  /**
   * Lịch sử: ghi công ảnh/nhạc đã dùng lúc dựng (không kèm đường file — chỉ nằm trên máy chạy job dựng, mất khi
   * job đó xong). historyAuto đọc lại trường này để hoàn tất (meta + thumbnail + đăng) một video đã dựng xong
   * ở lượt job trước mà chưa đăng được (vd hết quota AI lúc tạo tiêu đề/mô tả) — không phải dựng lại từ đầu.
   */
  historyCredits?: { images: { title: string; url: string; license: string; artist: string; synthetic: boolean }[]; musicFiles: string[] };
  /**
   * Lịch sử: dòng ghi công ảnh KHÔNG vừa mô tả (vượt trần 5000 byte của YouTube) — video lúc hoàn tất (meta/
   * thumbnail/đăng) còn ở chế độ riêng tư tới đúng giờ phát nên chưa đăng bình luận được ngay; daily.ts
   * (`postPendingCreditComments`) đăng bù khi video đã công khai rồi đóng dấu `creditsCommentedAt`.
   */
  overflowCredits?: string[];
  /** Đã đăng xong bình luận ghi công ảnh dư — có rồi thì không đăng lại. */
  creditsCommentedAt?: string;
  /** Số lần thử đăng bình luận ghi công ảnh dư thất bại — chỉ báo Telegram ở lần đầu, tránh spam mỗi lượt daily. */
  creditsCommentAttempts?: number;
};

/** Một lần render cho một chương: video dài + 1 Short + thumbnail, lưu ở GitHub Release `video-<id>`. */
export const videos = pgTable("videos", {
  id: serial("id").primaryKey(),
  chapterId: integer("chapter_id")
    .notNull()
    .references(() => chapters.id, { onDelete: "cascade" }),
  status: videoStatus("status").notNull().default("queued"),
  /** ID Pixabay theo từng đoạn của bản dựng thành công gần nhất. */
  radioClipIds: integer("radio_clip_ids").array().notNull().default([]),
  /** Null giữ cách dựng của video đã xếp hàng trước khi có format radio. */
  visualFormat: text("visual_format").$type<VisualFormat>(),
  meta: jsonb("meta").$type<VideoMeta>(),
  /** Tên file asset trong release → id asset GitHub, dùng để tải qua /api/videos/[id]/[file]. */
  assets: jsonb("assets").$type<Record<string, number>>().notNull().default({}),
  durationSec: integer("duration_sec"),
  error: text("error"),
  runUrl: text("run_url"),
  youtubeUrl: text("youtube_url"),
  /** Tiến độ từng bước do pipeline ghi — màn flow đọc để hiện node, ảnh cảnh, nhật ký. */
  progress: jsonb("progress").$type<VideoProgress>().notNull().default({ steps: {} }),
  youtubeVideoId: text("youtube_video_id"),
  youtubeShortId: text("youtube_short_id"),
  /** Kết quả QC vòng sửa cuối (spec §8.4) — `null` = video tạo trước tính năng QC/đăng lai (Task 9–12), giữ hành vi tự đăng cũ. */
  qc: jsonb("qc").$type<VideoQc | null>(),
  uploadStatus: text("upload_status").$type<"none" | "uploading" | "scheduled" | "failed">().notNull().default("none"),
  uploadError: text("upload_error"),
  /** Khung giờ đăng — tự đăng YouTube lên lịch đúng giờ này (hoặc người dùng đặt tay trong Studio). */
  publishAt: timestamp("publish_at", { withTimezone: true }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
},
  // Postgres KHÔNG tự tạo index cho khoá ngoại — thiếu mấy cái này thì mọi join videos↔chapters
  // và mọi bộ lọc theo trạng thái/lịch đăng đều quét toàn bảng.
  (t) => [
    index("videos_chapter_id_idx").on(t.chapterId),
    index("videos_status_idx").on(t.status),
    index("videos_publish_at_idx").on(t.publishAt),
    index("videos_upload_status_idx").on(t.uploadStatus),
  ],
);

export type Series = typeof series.$inferSelect;
export type Video = typeof videos.$inferSelect;
export type Chapter = typeof chapters.$inferSelect;

/** Cài đặt chung dạng key → JSON, vd bố cục node màn flow (dùng chung mọi video, mọi thiết bị). */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** Máy đã bật nhận Web Push (mỗi trình duyệt/PWA một dòng); `endpoint` duy nhất — đăng ký lại cùng máy thì ghi đè khoá. */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** Ghi nhận mỗi lượt làm việc của một vai đoàn phim — "ai làm gì, tới đâu" (spec §6), CrewRecorder (`pipeline/crew.ts`) ghi. */
export const crewJobs = pgTable(
  "crew_jobs",
  {
    id: serial("id").primaryKey(),
    /**
     * Gắn vào sản phẩm — nullable vì không phải vai nào cũng có đủ cả 3 (vd Research chưa có video).
     * Cố ý KHÔNG đặt FK tới videos/chapters/series: đây là sổ ghi việc (audit log), cần giữ lại dù sản phẩm
     * đã bị xoá — `clips.ts` xoá hẳn dòng `videos` (Short hết hạn/trùng), FK cascade sẽ xoá luôn lịch sử ghi việc.
     */
    videoId: integer("video_id"),
    chapterId: integer("chapter_id"),
    seriesId: integer("series_id"),
    role: text("role").$type<CrewRoleId>().notNull(),
    status: text("status").$type<CrewJobStatus>().notNull().default("queued"),
    /** Lần thứ mấy — tăng mỗi vòng sửa. */
    attempt: integer("attempt").notNull().default(1),
    /** AI thật sự đã làm (có thể khác AI chính của vai do rơi về dự phòng). */
    model: text("model"),
    startedAt: timestamp("started_at"),
    finishedAt: timestamp("finished_at"),
    /** 1 dòng người đọc được, đã cắt ≤ 300 ký tự. */
    summary: text("summary"),
    /** EDL/verdict QC/điểm… đã cắt ≤ 200 KB qua `capOutput`. */
    output: jsonb("output"),
    score: doublePrecision("score"),
    runUrl: text("run_url"),
  },
  (t) => [index("crew_jobs_video_id_idx").on(t.videoId), index("crew_jobs_role_started_at_idx").on(t.role, t.startedAt)],
);

/** Sổ kinh nghiệm — quy tắc đoàn phim rút ra từ số liệu thật, vòng đời `trial → active | retired` (spec §9). */
export const crewLessons = pgTable("crew_lessons", {
  id: serial("id").primaryKey(),
  role: text("role").$type<CrewRoleId>().notNull(),
  channel: text("channel").notNull(),
  /** 1 câu, làm được — vd "Mở đầu bằng câu hỏi, không mở bằng bối cảnh". */
  rule: text("rule").notNull(),
  /** Bằng chứng đã dẫn tới quy tắc: video, mốc, số đo. */
  evidence: jsonb("evidence").notNull(),
  status: text("status").$type<CrewLessonStatus>().notNull().default("trial"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  /** Các video dùng để đánh giá quy tắc trial. */
  trialVideoIds: integer("trial_video_ids").array().notNull().default([]),
  metricBefore: jsonb("metric_before").$type<CrewLessonMetric>(),
  metricAfter: jsonb("metric_after").$type<CrewLessonMetric>(),
  /** Lý do chuyển trạng thái (active/retired) — ghi lại mỗi lần đổi. */
  reason: text("reason"),
});

export type CrewJob = typeof crewJobs.$inferSelect;
export type CrewLesson = typeof crewLessons.$inferSelect;

/** Đếm lượt gọi AI theo ngày (giờ Pacific — Google reset quota free lúc 0h Pacific). */
export const aiUsage = pgTable(
  "ai_usage",
  {
    day: text("day").notNull(),
    model: text("model").notNull(),
    calls: integer("calls").notNull().default(0),
    limited: boolean("limited").notNull().default(false),
  },
  (t) => [unique("ai_usage_day_model").on(t.day, t.model)],
);

/**
 * Thống kê gọi AI theo việc, theo ngày giờ Việt Nam: lượt, lỗi, hết quota, token (null = CLI không trả), chi phí quy đổi
 * (micro-USD, null khi thiếu token/giá), thời gian xử lý và giây GPU. `ai_usage` giữ nguyên cho quota.
 */
export const aiJobUsage = pgTable(
  "ai_job_usage",
  {
    day: text("day").notNull(),
    job: text("job").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    calls: integer("calls").notNull().default(0),
    failures: integer("failures").notNull().default(0),
    quotaHits: integer("quota_hits").notNull().default(0),
    tokensIn: bigint("tokens_in", { mode: "number" }),
    tokensOut: bigint("tokens_out", { mode: "number" }),
    costMicros: bigint("cost_micros", { mode: "number" }),
    durationMs: bigint("duration_ms", { mode: "number" }).notNull().default(0),
    gpuSeconds: doublePrecision("gpu_seconds").notNull().default(0),
  },
  (t) => [unique("ai_job_usage_day_job_provider_model").on(t.day, t.job, t.provider, t.model)],
);

/** Toạ độ địa danh đã tra (OpenStreetMap Nominatim) — lat/lon NULL nghĩa là đã tra và không tìm thấy. */
export const places = pgTable("places", {
  query: text("query").primaryKey(),
  lat: doublePrecision("lat"),
  lon: doublePrecision("lon"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/** File nền được quản lý bằng ID Pixabay trong thư viện Release. */
export const radioClips = pgTable("radio_clips", {
  id: integer("id").primaryKey(),
  source: text().$type<RadioClipSource>().notNull().default(RadioClipSource.Library),
  scene: text("scene").$type<RadioScene>().notNull(),
  seconds: doublePrecision("seconds").notNull(),
  status: text("status").$type<`${RadioImportStatus}`>().notNull().default(RadioImportStatus.Ready),
  disabled: boolean("disabled").notNull().default(false),
  posterUrl: text("poster_url").notNull(),
  previewUrl: text("preview_url").notNull(),
}, table => [
  check("radio_clips_scene_check", sql`${table.scene} IN ('village','rice','market','night','rain','hospital','river','house','kitchen','temple')`),
  check("radio_clips_seconds_check", sql`${table.seconds} > 0`),
  check("radio_clips_status_check", sql`${table.status} IN ('pending','ready','failed')`),
]);

/** Nhật ký nối tiếp cho mỗi video. Hoàn tác trỏ tới revision gốc trên cùng video. */
export const radioEditHistory = pgTable("radio_edit_history", {
  id: serial("id").primaryKey(),
  videoId: integer("video_id").notNull().references(() => videos.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  sourceAssetId: bigint("source_asset_id", { mode: "number" }),
  segmentIndex: integer("segment_index").notNull(),
  change: jsonb("change").$type<RadioEditorChange>().notNull(),
  actor: text("actor").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  undoRevision: integer("undo_revision"),
}, table => [
  unique("radio_edit_history_video_revision").on(table.videoId, table.revision),
  unique("radio_edit_history_video_undo").on(table.videoId, table.undoRevision),
]);

/** Durable source snapshot and owner approval state for elder rewrites. */
export const lifeElderRewrites = pgTable("life_elder_rewrites", {
  /** One migration job per source chapter. */
  chapterId: integer(LIFE_ELDER_REWRITE_CHAPTER_COLUMN).primaryKey().references(() => chapters.id, { onDelete: "cascade" }),
  /** Original chapter, series and every sibling video before staging. */
  source: jsonb().notNull(),
  /** Exact staged chapter and sibling video records required by the source compare and swap. */
  sourceVersion: jsonb("source_version").notNull(),
  /** Pending, generating, awaiting_approval or approved. */
  state: text("state").$type<LifeElderRewriteState>().notNull().default(LifeElderRewriteState.Pending),
  /** Last durable reservation time; crashed work can be retried next Vietnam day. */
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
});

/** Operator diagnostics for one reserved rewrite attempt. */
export interface LifeElderAttemptFailure {
  /** Stage active when generation or persistence failed. */
  stage: string;
  /** Operator-safe explanation of the failure. */
  message: string;
  /** Last observed Doctor score for this attempt, null until a grade is returned. */
  lastDoctorScore: number | null;
}

/** Irrevocable AI attempt slots enforce the daily token budget across workers. */
export const lifeElderRewriteAttempts = pgTable("life_elder_rewrite_attempts", {
  /** Calendar day computed by PostgreSQL in Asia/Ho_Chi_Minh. */
  rewriteDate: date("rewrite_date").notNull(),
  /** Only slots one and two exist. */
  slot: integer("slot").notNull(),
  /** Chapter whose AI attempt consumes this slot. */
  chapterId: integer(LIFE_ELDER_REWRITE_CHAPTER_COLUMN).notNull(),
  /** Nullable for pre-migration attempts and attempts without an observed error. */
  failure: jsonb("failure").$type<LifeElderAttemptFailure>(),
  /** Database reservation timestamp, retained on failure or worker loss. */
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  unique("life_elder_rewrite_daily_slot").on(table.rewriteDate, table.slot),
  unique("life_elder_rewrite_daily_chapter").on(table.rewriteDate, table.chapterId),
  check("life_elder_rewrite_slot_range", sql`${table.slot} between 1 and 2`),
]);

/**
 * Nhật ký từng lượt gọi AI (ghi cùng chỗ với `ai_job_usage`): lúc, việc, nguồn, model, kết quả, nguyên nhân lỗi,
 * thông điệp rút gọn và thời gian. Cho P95 độ trễ, biểu đồ theo giờ và bảng lỗi. Giữ 30 ngày, tối đa 50.000 dòng.
 */
export const aiCallLog = pgTable(
  "ai_call_log",
  {
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    job: text("job").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    outcome: text("outcome").notNull(),
    cause: text("cause"),
    errorMessage: text("error_message"),
    durationMs: integer("duration_ms").notNull(),
  },
  (t) => [index("ai_call_log_at_idx").on(t.at.desc())],
);
