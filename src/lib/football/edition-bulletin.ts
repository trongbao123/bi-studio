import { z } from "zod";
import { BULLETIN_VERSION } from "./constants/edition.constant";
import type { FootballSlot } from "./edition";
import type { FootballPick } from "./editorial";
import { FootballEdition } from "./enums/FootballEdition.enum";
import { FootballRegion } from "./enums/FootballRegion.enum";
import { ScriptSegmentKind } from "./enums/ScriptSegmentKind.enum";
import { SensitivityLevel } from "./enums/SensitivityLevel.enum";
import { TransferState } from "./enums/TransferState.enum";
import type { PremierLeagueFixture, PremierLeagueResult } from "./fixtures";
import type { ScriptSegment } from "./script";
import type { ListedResult } from "./script-prompts";

/** Bài báo nguồn của một tin, để mô tả video ghi công kèm link. */
export interface FootballSourceLink {
  /** Tên báo. */
  outlet: string;
  /** Đường dẫn bài. */
  url: string;
}

/** Phần của tin biên tập mà bước dựng cần; thân bài không lưu. */
export type FootballBulletinPick = Pick<
  FootballPick,
  "id" | "storyIds" | "headline" | "outlets" | "transfer" | "sensitivity" | "region" | "court" | "unconfirmed"
> & {
  /** Bài nguồn của tin; bản tin cũ không có. */
  links?: FootballSourceLink[];
};

/** Mọi thứ cần để dựng lại đúng hình một bản tin, lưu ở `chapters.dossier.bulletin`. */
export interface FootballBulletinSnapshot {
  version: typeof BULLETIN_VERSION;
  date: string;
  edition: FootballEdition;
  title: string;
  segments: ScriptSegment[];
  picks: FootballBulletinPick[];
  results: PremierLeagueResult[];
  upcoming: PremierLeagueFixture[];
  fixtures?: PremierLeagueFixture[];
  /** Tỉ số giải ngoài Ngoại hạng Anh; `kickoff` chỉ đúng ngày, không in giờ. */
  confirmed?: ListedResult[];
  /** Cảnh báo biên tập của bản này, để chủ kênh đọc trước khi duyệt. */
  warnings?: string[];
}

const instant = z.iso.datetime().transform((text) => new Date(text));
const fixtureShape = { id: z.int(), kickoff: instant, finished: z.boolean(), started: z.boolean(), home: z.string(), away: z.string() };
const fixture = z.object({ ...fixtureShape, homeScore: z.int().nullable(), awayScore: z.int().nullable() });
const result = z.object({ ...fixtureShape, homeScore: z.int(), awayScore: z.int() });

const confirmedResult = z.object({
  home: z.string(), away: z.string(), homeScore: z.int(), awayScore: z.int(), kickoff: instant, league: z.string(), sources: z.array(z.string()),
  venueKnown: z.boolean().optional(), penalties: z.object({ home: z.int(), away: z.int() }).nullable().optional(),
});

const segment = z.object({ kind: z.enum(ScriptSegmentKind), storyIds: z.array(z.string()), text: z.string() });

const pick = z.object({
  id: z.string(),
  storyIds: z.array(z.string()),
  headline: z.string(),
  outlets: z.array(z.string()),
  transfer: z.enum(TransferState),
  sensitivity: z.enum(SensitivityLevel),
  region: z.enum(FootballRegion),
  court: z.boolean(),
  unconfirmed: z.boolean(),
  links: z.array(z.object({ outlet: z.string(), url: z.url() })).optional(),
});

const bulletinSchema = z.object({
  version: z.literal(BULLETIN_VERSION),
  date: z.string(),
  edition: z.enum(FootballEdition),
  title: z.string().min(1),
  segments: z.array(segment).min(1),
  picks: z.array(pick).min(1),
  results: z.array(result),
  upcoming: z.array(fixture),
  fixtures: z.array(fixture).optional(),
  confirmed: z.array(confirmedResult).optional(),
  warnings: z.array(z.string()).optional(),
});

/**
 * Đọc bản tin đã lưu (ngày là chuỗi ISO), bỏ trường thừa và đối chiếu đúng khung.
 * @param stored - giá trị JSON và khung đang làm
 * @returns bản tin với ngày kiểu `Date`
 * @throws Error khi thiếu, hỏng hoặc thuộc khung khác
 */
export function parseFootballBulletin({ value, slot }: { value: unknown; slot: Pick<FootballSlot, "date" | "edition"> }): FootballBulletinSnapshot {
  const label = `Bản tin đã lưu của khung ${slot.date}/${slot.edition}`;
  const parsed = bulletinSchema.safeParse(value);
  if (!parsed.success) {
    const detail = z.prettifyError(parsed.error);
    throw new Error(`${label} thiếu hoặc hỏng: ${detail}`);
  }

  const bulletin: FootballBulletinSnapshot = parsed.data;
  const sameSlot = bulletin.date === slot.date && bulletin.edition === slot.edition;
  if (!sameSlot) {
    throw new Error(`${label} lại ghi ${bulletin.date}/${bulletin.edition}.`);
  }

  return bulletin;
}
