import type { VideoMeta } from "@/db/schema";
import { tagCost, youtubeTagText } from "../youtube-tags";
import {
  CHAPTER_LABELS, CHAPTER_MIN_COUNT, CHAPTER_MIN_GAP_SECONDS, CHAPTERS_HEADING, EDITION_DESCRIPTION_NAMES, FIXTURES_SOURCE_LINE, FOOTBALL_AI_NOTE,
  FOOTBALL_BASE_TAGS, RUMOUR_LABEL, SOURCES_HEADING, STORIES_HEADING, TRANSFER_TAG, UNCONFIRMED_LABEL, YOUTUBE_DESCRIPTION_MAX_BYTES,
  YOUTUBE_TAGS_MAX_CHARS, YOUTUBE_TITLE_MAX_CHARS,
} from "./constants/youtube-meta.constant";
import type { FootballBulletinPick, FootballBulletinSnapshot } from "./edition-bulletin";
import { TransferState } from "./enums/TransferState.enum";
import type { ScriptSegment } from "./script";
import { spokenSegments } from "./scenes";
import { detectFootballTeams } from "./teams";

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

/** Bản tin đã lưu cùng kết quả dựng, đủ để viết meta mà không gọi AI. */
export interface FootballMetaRequest {
  /** Bản tin đã soát. */
  bulletin: FootballBulletinSnapshot;
  /** Giây bắt đầu của từng đoạn đọc, theo thứ tự đọc. */
  segmentStarts: number[];
  /** Ghi công nhạc; rỗng khi không có. */
  credits: string;
}

interface Chapter {
  start: number;
  label: string;
}

const plain = (text: string) => text.replace(/[<>]/g, "");

function clippedTitle(title: string): string {
  const cleaned = plain(title).trim();
  if (cleaned.length <= YOUTUBE_TITLE_MAX_CHARS) {
    return cleaned;
  }

  const head = cleaned.slice(0, YOUTUBE_TITLE_MAX_CHARS + 1);
  const lastSpace = head.lastIndexOf(" ");
  const end = lastSpace > 0 ? lastSpace : YOUTUBE_TITLE_MAX_CHARS;

  return head.slice(0, end).trimEnd();
}

function labelled({ headline, transfer, unconfirmed }: FootballBulletinPick): string {
  if (transfer === TransferState.RUMOUR) {
    return `${headline} ${RUMOUR_LABEL}`;
  }

  return unconfirmed ? `${headline} ${UNCONFIRMED_LABEL}` : headline;
}

function segmentLabel({ segment, picks }: { segment: ScriptSegment; picks: FootballBulletinPick[] }): string | null {
  const pick = picks.find((candidate) => segment.storyIds.includes(candidate.id));
  if (pick) {
    return labelled(pick);
  }

  return CHAPTER_LABELS[segment.kind] ?? null;
}

function clock(seconds: number): string {
  const total = Math.floor(seconds);
  const hours = Math.floor(total / SECONDS_PER_HOUR);
  const pastHour = total % SECONDS_PER_HOUR;
  const minutes = Math.floor(pastHour / SECONDS_PER_MINUTE);
  const pad = (value: number) => String(value).padStart(2, "0");
  const tail = `${pad(minutes)}:${pad(total % SECONDS_PER_MINUTE)}`;

  return hours > 0 ? `${hours}:${tail}` : tail;
}

function chapterLines({ bulletin, segmentStarts }: FootballMetaRequest): string[] {
  const segments = spokenSegments(bulletin.segments) as ScriptSegment[];
  if (segmentStarts.length !== segments.length) {
    return [];
  }

  const kept: Chapter[] = [];
  for (const [index, segment] of segments.entries()) {
    const label = segmentLabel({ segment, picks: bulletin.picks });
    const start = index === 0 ? 0 : segmentStarts[index];
    const previous = kept.at(-1);
    const spaced = !previous || start - previous.start >= CHAPTER_MIN_GAP_SECONDS;
    if (label && spaced) {
      kept.push({ start, label });
    }
  }

  if (kept.length < CHAPTER_MIN_COUNT) {
    return [];
  }

  const lines = kept.map(({ start, label }) => `${clock(start)} ${label}`);

  return lines;
}

function sourceLines({ picks, results, upcoming }: FootballBulletinSnapshot): string[] {
  const links = picks.flatMap((pick) => pick.links ?? []);
  const lines = links.map(({ outlet, url }) => `- ${outlet}: ${url}`);
  const unique = [...new Set(lines)];
  const usesFixtures = results.length > 0 || upcoming.length > 0;

  return usesFixtures ? [...unique, `- ${FIXTURES_SOURCE_LINE}`] : unique;
}

const byteLength = (text: string) => Buffer.byteLength(text, "utf8");

interface Section {
  heading: string;
  lines: string[];
}

function section({ heading, lines, budget }: Section & { budget: number }): string {
  const kept: string[] = [];
  let used = byteLength(heading);
  for (const line of lines) {
    const cleaned = plain(line);
    used += byteLength(cleaned) + 1;
    if (used > budget) {
      break;
    }

    kept.push(cleaned);
  }

  const block = kept.length > 0 ? [heading, ...kept].join("\n") : "";

  return block;
}

function description(request: FootballMetaRequest): string {
  const { bulletin, credits } = request;
  const [year, month, day] = bulletin.date.split("-");
  const editionName = EDITION_DESCRIPTION_NAMES[bulletin.edition];
  const intro = `${editionName} ngày ${day}/${month}/${year}.`;
  const credit = plain(credits);
  const mandatory = [credit, FOOTBALL_AI_NOTE].filter(Boolean);
  const reserved = [intro, ...mandatory].join("\n\n");
  let budget = YOUTUBE_DESCRIPTION_MAX_BYTES - byteLength(reserved);
  const separator = byteLength("\n\n");
  const take = (part: Section) => {
    const block = section({ ...part, budget: budget - separator });
    budget -= block ? byteLength(block) + separator : 0;

    return block;
  };
  const links = sourceLines(bulletin);
  const sources = take({ heading: SOURCES_HEADING, lines: links });
  const chapterList = chapterLines(request);
  const chapters = take({ heading: CHAPTERS_HEADING, lines: chapterList });
  const headlines = bulletin.picks.map((pick) => `• ${labelled(pick)}`);
  const stories = take({ heading: STORIES_HEADING, lines: headlines });
  const blocks = [intro, stories, chapters, sources, ...mandatory].filter(Boolean);

  return blocks.join("\n\n");
}

/**
 * Bộ tag bóng đá trong trần của YouTube, bỏ trùng không phân biệt hoa thường; không kèm bộ tag cố định của kênh truyện.
 * @param tags - tag thô
 * @returns tag đã làm sạch, giữ thứ tự
 */
export function footballTags(tags: readonly string[]): string[] {
  const kept: string[] = [];
  const seen = new Set<string>();
  let used = 0;
  for (const raw of tags) {
    const tag = youtubeTagText(raw);
    const key = tag.toLowerCase();
    const separator = kept.length > 0 ? 1 : 0;
    const cost = tagCost(tag) + separator;
    const fits = used + cost <= YOUTUBE_TAGS_MAX_CHARS;
    const usable = tag !== "" && !seen.has(key) && fits;
    if (usable) {
      kept.push(tag);
      seen.add(key);
      used += cost;
    }
  }

  return kept;
}

function bulletinTags({ picks }: FootballBulletinSnapshot): string[] {
  const teams = picks.flatMap((pick) => detectFootballTeams(pick.headline));
  const names = teams.map((team) => team.replaceAll("-", " "));
  const hasTransfer = picks.some((pick) => pick.transfer !== TransferState.NONE);
  const transfer = hasTransfer ? [TRANSFER_TAG] : [];

  return footballTags([...FOOTBALL_BASE_TAGS, ...transfer, ...names]);
}

/**
 * Tiêu đề, mô tả và tag dựng bằng code từ bản tin đã soát: không thêm khẳng định nào, không gọi AI.
 * @param request - bản tin, cảnh đã dựng và ghi công nhạc
 * @returns meta video dài; không có Short
 */
export function footballVideoMeta(request: FootballMetaRequest): VideoMeta {
  const { bulletin } = request;
  const title = clippedTitle(bulletin.title);
  const body = description(request);
  const tags = bulletinTags(bulletin);

  return { title, description: body, tags, shortTitle: "", shortDescription: "" };
}
