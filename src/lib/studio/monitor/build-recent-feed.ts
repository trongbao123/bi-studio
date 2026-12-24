import type { NodeId } from "@/lib/flow/model";
import { normalizeProgress, type StepProgress } from "@/lib/flow/progress";
import { WebWriteEventKind } from "@/lib/story/enums/WebWriteEventKind.enum";
import { FEED_LIMIT } from "./constants/monitor.constant";
import type { FeedEntry, MonitorFacts, MonitorVideo } from "./monitor.types";

const DONE_STATE: StepProgress["state"] = "done";

const STEP_DONE_TEXT: Partial<Record<NodeId, string>> = {
  agent: "xong tiêu đề, mô tả",
  tts: "đọc xong giọng",
  images: "vẽ đủ ảnh",
  video: "dựng xong",
  youtube: "đăng lên YouTube",
};

function stepEntries(video: MonitorVideo): FeedEntry[] {
  const { steps } = normalizeProgress(video.progress);

  const toEntries = ([node, step]: [string, StepProgress]) => {
    const text = STEP_DONE_TEXT[node as NodeId];
    const at = Date.parse(step.finishedAt ?? "");
    const isDone = step.state === DONE_STATE && !Number.isNaN(at);

    return text && isDone ? [{ at: new Date(at), text: `Ch.${video.chapterNumber} ${text}` }] : [];
  };

  return Object.entries(steps).flatMap(toEntries);
}

function artEntries({ webArt, chapterNumber }: MonitorVideo): FeedEntry[] {
  const latest = webArt?.doneAt.toSorted((left, right) => right.getTime() - left.getTime()).at(0);
  if (!latest) {
    return [];
  }

  return [{ at: latest, text: `Chrome vẽ xong ảnh ${webArt?.done} của Ch.${chapterNumber}` }];
}

/**
 * Gộp nhật ký bước dựng, ảnh vẽ và truyện viết xong, mới nhất trước.
 * @param facts - dữ liệu của lượt đọc
 * @returns vài dòng mới nhất
 */
export function buildRecentFeed({ videos, writeLog }: Pick<MonitorFacts, "videos" | "writeLog">): FeedEntry[] {
  const fromVideos = videos.flatMap((video) => [...stepEntries(video), ...artEntries(video)]);
  const finished = writeLog.filter((event) => event.kind === WebWriteEventKind.Finished);
  const fromWrites = finished.map((event) => ({ at: new Date(event.at), text: "Chrome viết xong một chương truyện" }));

  const newestFirst = [...fromVideos, ...fromWrites].toSorted((left, right) => right.at.getTime() - left.at.getTime());
  const latest = newestFirst.slice(0, FEED_LIMIT);

  return latest;
}
