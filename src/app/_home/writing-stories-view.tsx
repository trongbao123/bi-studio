import { ArrowRight, PenLine, Plus } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Bone } from "@/components/skeletons";
import type { WritingStory } from "@/lib/home/story-card-model";
import { CardFrame, EmptyBody, ErrorBody, ProgressBar } from "./card-states";
import { HEAD_ICON_SIZE, ICON_SIZE, NEW_STORY_PATH, STORIES_HREF, STORY_SKELETON_ROWS } from "./constants/home-view.constant";
import { SectionStatus } from "./enums/SectionStatus.enum";
import { loadWritingStories } from "./load-render";
import { ScoreView } from "./score-view";
import { settleSection } from "./section";

/** Nhãn thẻ truyện đang viết. */
const STORIES_ARIA_LABEL = "Truyện đang viết";

/**
 * Thẻ truyện đang viết, tối đa 3: tên, kênh, trạng thái, thanh từ/mục tiêu hoặc điểm dàn ý khi chưa có chữ.
 * @param props - các truyện đang viết
 * @returns thẻ
 */
export function WritingStoriesView({ stories }: { stories: WritingStory[] }) {
  const action = <Link href={STORIES_HREF} className="ui-seeall">Xem hết<ArrowRight size={ICON_SIZE} aria-hidden="true" /></Link>;
  if (stories.length === 0) {
    return (
      <CardFrame label={STORIES_ARIA_LABEL} title={STORIES_ARIA_LABEL} icon={<PenLine size={HEAD_ICON_SIZE} />} action={action}>
        <EmptyBody title="Chưa có truyện nào đang viết" hint="Bắt đầu một dàn ý, máy sẽ viết tiếp.">
          <Link href={NEW_STORY_PATH} className="ui-cta"><Plus size={ICON_SIZE} aria-hidden="true" />Viết truyện mới</Link>
        </EmptyBody>
      </CardFrame>
    );
  }

  return (
    <CardFrame label={STORIES_ARIA_LABEL} title={STORIES_ARIA_LABEL} icon={<PenLine size={HEAD_ICON_SIZE} />} action={action}>
      {stories.map((story) => (
        <Link key={story.key} href={story.href} className="ui-story">
          <div className="ui-story-top">
            <div className="ui-story-text">
              <p className="ui-b ui-clamp2">{story.title}</p>
              <p className="ui-sub"><i className="ui-cdot" data-ch={story.channel} aria-hidden="true" /><span>{story.channelName}</span></p>
            </div>
            <span className="ui-chip" data-tone="run"><i aria-hidden="true" />{story.stateLabel}</span>
          </div>
          {story.percent !== null && story.wordsText ? (
            <div className="ui-kv"><ProgressBar percent={story.percent} tone="accent" /><span className="ui-t4 ui-num">{story.wordsText}</span></div>
          ) : (
            <ScoreView score={story.outlineScore} />
          )}
        </Link>
      ))}
    </CardFrame>
  );
}

/**
 * Thẻ truyện đang viết khi không đọc được.
 * @returns thẻ lỗi
 */
export function WritingStoriesError() {
  return (
    <CardFrame label={STORIES_ARIA_LABEL} title={STORIES_ARIA_LABEL} icon={<PenLine size={HEAD_ICON_SIZE} />} role="alert">
      <ErrorBody title="Chưa tải được truyện đang viết" hint="Các khối khác vẫn dùng được." />
    </CardFrame>
  );
}

/**
 * Khung xương thẻ truyện đang viết.
 * @returns khung xương
 */
export function WritingStoriesSkeleton() {
  const rows = Array.from({ length: STORY_SKELETON_ROWS }, (_, index) => index);

  return (
    <CardFrame label={STORIES_ARIA_LABEL} title={STORIES_ARIA_LABEL} icon={<PenLine size={HEAD_ICON_SIZE} />} isBusy>
      <div className="ui-skrows">{rows.map((row) => <Bone key={`story-skeleton-${row}`} className="h-10 w-full rounded-lg" />)}</div>
    </CardFrame>
  );
}

/**
 * Truyện đang viết của phạm vi đang xem; lỗi đọc chỉ làm thẻ này hiện trạng thái lỗi.
 * @returns thẻ
 */
export async function WritingStoriesSection() {
  await connection();
  const section = await settleSection("truyện đang viết", () => loadWritingStories());
  if (section.status === SectionStatus.Failed) {
    return <WritingStoriesError />;
  }

  return <WritingStoriesView stories={section.data} />;
}
