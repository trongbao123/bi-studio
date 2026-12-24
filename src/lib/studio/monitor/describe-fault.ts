import { classifyVideoError } from "@/app/videos/video-error";
import { FOOTBALL_CHANNEL_KEY } from "@/lib/football/football-story";
import { normalizeProgress } from "@/lib/flow/progress";
import { STATUS_READY, STATUS_RENDERING, UPLOAD_FAILED, UPLOAD_UPLOADING } from "./constants/monitor.constant";
import { FaultFix } from "./enums/FaultFix.enum";
import { MonitorStage } from "./enums/MonitorStage.enum";
import type { Classification, MonitorFault, MonitorVideo } from "./monitor.types";

/** Đầu vào mô tả một mục hỏng. */
export interface FaultInput {
  /** Video hỏng. */
  video: MonitorVideo;
  /** Phân loại của video. */
  classification: Classification;
}

const YOUTUBE_AUTH_PATTERN = /token youtube|bị thu hồi|insufficientpermissions|invalid_grant|google oauth lỗi/i;

const AI_LOGIN_ERROR_IDS: readonly string[] = ["ai-auth", "ai-access"];

const FIX_LABELS: Record<FaultFix, string> = {
  [FaultFix.Rerender]: "Dựng lại video",
  [FaultFix.Republish]: "Đăng lại",
  [FaultFix.ReconnectYoutube]: "Kết nối lại kênh",
  [FaultFix.SignInAi]: "Đăng nhập lại AI",
  [FaultFix.OpenVideo]: "Mở video",
};

const FIX_ADVICE: Record<FaultFix, string> = {
  [FaultFix.Rerender]: "Phần đã làm xong vẫn còn, dựng lại là chạy tiếp.",
  [FaultFix.Republish]: "Bấm đăng lại để thử lần nữa.",
  [FaultFix.ReconnectYoutube]: "Kênh đã mất quyền đăng. Kết nối lại kênh rồi đăng lại.",
  [FaultFix.SignInAi]: "Phiên đăng nhập AI không dùng được nữa. Đăng nhập lại rồi dựng lại.",
  [FaultFix.OpenVideo]: "Mở video để xem và xử lý.",
};

const REASONS: Partial<Record<string, string>> = {
  ffmpeg: "Phần mềm ghép phim dừng giữa chừng.",
  "youtube-quota": "YouTube đã hết lượt đăng trong ngày.",
  "ai-quota": "AI đã hết lượt.",
  moderation: "Một ảnh bị chặn vì nội dung.",
  image: "Vẽ ảnh bị lỗi.",
  "image-quota": "Đã hết lượt vẽ ảnh.",
  tts: "Tạo giọng đọc bị lỗi.",
  kaggle: "Máy thuê ngoài gặp lỗi.",
};

const ERROR_STAGES: Partial<Record<string, MonitorStage>> = {
  ffmpeg: MonitorStage.Video, tts: MonitorStage.Voice, image: MonitorStage.Art, "image-quota": MonitorStage.Art, moderation: MonitorStage.Art,
  "youtube-quota": MonitorStage.Publish, "youtube-auth": MonitorStage.Publish,
};

const UNKNOWN_REASON = "Máy gặp lỗi chưa nhận ra.";

const MACHINE_DEAD_REASON = "Máy dựng đã tắt giữa chừng.";

const STAGE_FAILURES: Record<MonitorStage, string> = {
  [MonitorStage.Title]: "chưa làm được tiêu đề",
  [MonitorStage.Voice]: "không đọc được giọng",
  [MonitorStage.Art]: "không vẽ được ảnh",
  [MonitorStage.Video]: "không dựng được video",
  [MonitorStage.Publish]: "chưa đăng được lên YouTube",
};

function rawError(video: MonitorVideo): string | null {
  const stepList = Object.values(normalizeProgress(video.progress).steps);
  const stepError = stepList.find((step) => step.state === "error")?.error;

  return video.error ?? video.uploadError ?? stepError ?? null;
}

function pickFix({ video, classification }: FaultInput): FaultFix {
  const error = rawError(video) ?? "";
  const isFootball = video.channel === FOOTBALL_CHANNEL_KEY;
  const rerender = video.hasYoutube || isFootball ? FaultFix.OpenVideo : FaultFix.Rerender;
  if (classification.isMachineDead) {
    return rerender;
  }

  if (YOUTUBE_AUTH_PATTERN.test(error)) {
    return FaultFix.ReconnectYoutube;
  }

  if (AI_LOGIN_ERROR_IDS.includes(classifyVideoError(error).id)) {
    return FaultFix.SignInAi;
  }

  const isPublishable = video.status === STATUS_READY && !video.hasYoutube;
  if (video.uploadStatus === UPLOAD_FAILED && isPublishable) {
    return FaultFix.Republish;
  }

  const isBusy = video.uploadStatus === UPLOAD_UPLOADING || video.status === STATUS_RENDERING;

  return isBusy ? FaultFix.OpenVideo : rerender;
}

function explain({ video, classification, fix }: FaultInput & { fix: FaultFix }): string {
  if (classification.isMachineDead) {
    return `${MACHINE_DEAD_REASON} ${FIX_ADVICE[fix]}`;
  }

  const isLoginFix = fix === FaultFix.ReconnectYoutube || fix === FaultFix.SignInAi;
  if (isLoginFix) {
    return FIX_ADVICE[fix];
  }

  const { id } = classifyVideoError(rawError(video) ?? "");

  const reason = REASONS[id] ?? UNKNOWN_REASON;

  return `${reason} ${FIX_ADVICE[fix]}`;
}

/**
 * Một mục hỏng thật: tên lỗi, vì sao, đúng một nút sửa và chi tiết gốc.
 * @param broken - video và phân loại
 * @returns mục hỏng
 */
export function describeFault(broken: FaultInput): MonitorFault {
  const { video, classification } = broken;
  const fix = pickFix(broken);
  const stage = ERROR_STAGES[classifyVideoError(rawError(video) ?? "").id] ?? classification.stage;
  const failure = classification.isMachineDead ? "bị dừng giữa chừng" : STAGE_FAILURES[stage];

  return {
    videoId: video.id, title: `Ch.${video.chapterNumber} ${failure}`, why: explain({ ...broken, fix }), videoTitle: video.title,
    channel: video.channel, detail: rawError(video), fix, fixLabel: FIX_LABELS[fix],
  };
}
