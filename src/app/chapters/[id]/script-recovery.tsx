import { heldChapterVersion } from "@/lib/story/held-chapter";
import { lifeElderIssues } from "@/lib/story/life-elder";
import { misplacedChannelCta } from "@/lib/story/life-anti-template";
import { splitLifeTeaser } from "@/lib/story/life-teaser";
import type { Chapter } from "@/db/schema";
import { HeldChapterEditor } from "./held-editor";

/** Convert relative text offsets to percentages. */
const PERCENT_SCALE = 100;

/**
 * Locate warnings in the original script before opening the editor.
 * @param props - Held video and approved source.
 * @returns Editor for a chapter with a narrator profile.
 */
export function ScriptRecovery({ chapter, videoId }: { chapter: Chapter; videoId: number }) {
  if (!chapter.elderProfile) return null;

  const version = heldChapterVersion(chapter, videoId);
  const content = chapter.content.replace(/\r\n?/g, "\n");
  const body = splitLifeTeaser(content).body;
  const match = misplacedChannelCta(body);
  const relativePosition = match ? match.index / body.length : 0;
  const percent = relativePosition * PERCENT_SCALE;
  const invitation = match && {
    text: match[0], position: Math.round(percent), offset: content.lastIndexOf(body) + match.index,
  };
  const issues = lifeElderIssues({ profile: chapter.elderProfile, content });

  return <HeldChapterEditor key={version} source={{ chapterId: chapter.id, videoId, version }} content={content}
    issues={issues} invitation={invitation} />;
}
