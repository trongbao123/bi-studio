import { z } from "zod";
import { FootballEdition } from "@/lib/football/enums/FootballEdition.enum";
import type { FootballScriptInput } from "@/lib/football/scene-input";

const fixtureShape = z.object({
  id: z.number(),
  kickoff: z.coerce.date(),
  finished: z.boolean(),
  started: z.boolean(),
  home: z.string(),
  away: z.string(),
  homeScore: z.number().nullable(),
  awayScore: z.number().nullable(),
});

const storyShape = z.object({
  storyIds: z.array(z.string()),
  headline: z.string(),
  outlets: z.array(z.string()),
  transfer: z.string(),
  region: z.string().optional(),
  court: z.boolean().optional(),
  unconfirmed: z.boolean().optional(),
  sensitivity: z.string().optional(),
});

const confirmedShape = z.object({
  home: z.string(),
  away: z.string(),
  homeScore: z.number(),
  awayScore: z.number(),
  kickoff: z.coerce.date(),
  league: z.string(),
  sources: z.array(z.string()),
  venueKnown: z.boolean().optional(),
  penalties: z.object({ home: z.number(), away: z.number() }).nullable().optional(),
});

const inputShape = z.object({
  date: z.iso.date(),
  edition: z.enum(FootballEdition),
  title: z.string(),
  segments: z.array(z.object({ kind: z.string(), storyIds: z.array(z.string()), text: z.string() })),
  stories: z.array(storyShape),
  results: z.array(fixtureShape.extend({ homeScore: z.number(), awayScore: z.number() })),
  confirmedResults: z.array(confirmedShape).optional(),
  illustrations: z.array(z.object({ storyId: z.string(), file: z.string() })).optional(),
  upcoming: z.array(fixtureShape),
  fixtures: z.array(fixtureShape).optional(),
});

/** Đọc file JSON kịch bản chạy tay. */
export function parseRenderInput(raw: string): FootballScriptInput {
  const parsed: unknown = JSON.parse(raw);

  return inputShape.parse(parsed);
}
