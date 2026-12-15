import { z } from "zod";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { UNICODE_FORM } from "./life-promise";
import { splitLifeTeaser } from "./life-teaser";
import { LifeElderTopicGroup } from "./enums/LifeElderTopicGroup.enum";
import { LIFE_ELDER_ASSET_PATTERN, LIFE_ELDER_BURDEN_PATTERN, LIFE_ELDER_DEFAULT_AGE, LIFE_ELDER_FAMILY_PATTERN, LIFE_ELDER_IDENTITY_PATTERN, LIFE_ELDER_INDEPENDENCE_PATTERN, LIFE_ELDER_LOVE_PATTERN, LIFE_ELDER_MAX_AGE, LIFE_ELDER_MIN_AGE, LIFE_ELDER_QUOTED_SPEECH, LIFE_ELDER_INHERITANCE_PATTERN, LIFE_ELDER_MALE_NARRATOR_PATTERN, LIFE_ELDER_FEMALE_NARRATOR_PATTERN } from "./constants/life-elder.constant";

export { LifeElderTopicGroup };

/** Persisted narrator facts; legacy chapters keep this nullable. */
export const lifeElderProfileSchema = z.object({ age: z.number().int().min(LIFE_ELDER_MIN_AGE).max(LIFE_ELDER_MAX_AGE), gender: z.enum(["male", "female"]), topicGroup: z.enum(LifeElderTopicGroup) });
/** One narrator identity shared by script, audio and images. */
export type LifeElderProfile = z.infer<typeof lifeElderProfileSchema>;

/** Source used to suggest a topic without AI or persistence. */
export interface LifeElderProposalInput {
  /** Existing story title. */
  title: string;
  /** Existing story outline. */
  outline: string;
  /** Stable story number for callers. */
  number: number;
}

/** Choose the closest topic from source; unrelated sources receive the primary elder topic. */
export function proposeLifeElderProfile(source: LifeElderProposalInput): LifeElderProfile {
  const text = `${source.title}\n${source.outline}`.normalize(UNICODE_FORM);
  const identity = narratorIdentity(source.outline);
  const eligibleAge = identity && identity.age >= LIFE_ELDER_MIN_AGE && identity.age <= LIFE_ELDER_MAX_AGE;
  const age = eligibleAge ? identity.age : LIFE_ELDER_DEFAULT_AGE;
  const explicitGender = identity?.gender ?? narratorGender(text);
  const gender = explicitGender ?? "female";
  const topicGroup = elderTopic(text);

  return { age, gender, topicGroup };
}

/** Topic order prevents generic asset words overriding the story's specific conflict. */
function elderTopic(text: string): LifeElderTopicGroup {
  if (LIFE_ELDER_INDEPENDENCE_PATTERN.test(text)) {
    return LifeElderTopicGroup.IndependentOldAge;
  }
  if (LIFE_ELDER_INHERITANCE_PATTERN.test(text)) {
    return LifeElderTopicGroup.InheritanceConflict;
  }
  if (LIFE_ELDER_BURDEN_PATTERN.test(text)) {
    return LifeElderTopicGroup.BurdenReversal;
  }
  if (LIFE_ELDER_LOVE_PATTERN.test(text)) {
    return LifeElderTopicGroup.LateLifeLove;
  }

  return LifeElderTopicGroup.InheritanceConflict;
}

/** Return only the unquoted first-person identity established by the body. */
function narratorIdentity(content: string): { age: number; gender: LifeElderProfile["gender"] | undefined } | undefined {
  const body = content.normalize(UNICODE_FORM).replace(LIFE_ELDER_QUOTED_SPEECH, " ").trim();
  const pattern = new RegExp(LIFE_ELDER_IDENTITY_PATTERN.source, LIFE_ELDER_IDENTITY_PATTERN.flags);
  const matches = [...body.matchAll(pattern)];
  const identities = matches.map(match => ({ age: Number(match[2]), gender: match[1]?.toLowerCase() }));
  const identity = identities[0];
  if (!identity || identities.some(other => other.age !== identity.age)) {
    return undefined;
  }

  const gender = narratorGender(body);

  return { age: identity.age, gender };
}

/** Explicit profile and independent text supplied for mechanical checks. */
export interface LifeElderEvidenceInput {
  /** Proposed/stored identity, never used as evidence. */
  profile: LifeElderProfile;
  /** Original audible source content. */
  content: string;
}

/** Machine checks supplement the Doctor; no title/metadata can prove the narrator's identity. */
export function lifeElderIssues({ profile, content }: LifeElderEvidenceInput): string[] {
  const issues: string[] = [];
  const validProfile = lifeElderProfileSchema.safeParse(profile);
  if (!validProfile.success) {
    return ["Hồ sơ người kể cao tuổi không hợp lệ."];
  }

  const body = splitLifeTeaser(content).body;
  const identity = narratorIdentity(body);
  if (!identity || identity.age !== profile.age) {
    issues.push("Tuổi người kể trong thân không khớp hồ sơ 60–75 tuổi.");
  }
  if (!identity?.gender || identity.gender !== profile.gender) {
    issues.push("Giới tính người kể trong thân chưa xác nhận đúng hồ sơ.");
  }
  if (!LIFE_ELDER_FAMILY_PATTERN.test(body)) {
    issues.push("Thân truyện thiếu quan hệ con cái/con dâu/con rể cụ thể.");
  }
  if (!LIFE_ELDER_ASSET_PATTERN.test(body)) {
    issues.push("Thân truyện thiếu tài sản hoặc khoản tiền cụ thể.");
  }

  return issues;
}

/** Compatible chapter view for render paths and old fixtures. */
export interface LifeElderNarratorInput {
  /** Nullable migration field; absent in old fixtures. */
  elderProfile?: LifeElderProfile | null;
  /** Original body used as evidence. */
  content: string;
  /** Original story title. */
  title: string;
  /** Original outline. */
  outline: string;
}

/** Legacy records retain their existing path; declared profiles must agree with original body facts. */
export function lifeElderNarrator(chapter: LifeElderNarratorInput): LifeElderProfile | undefined {
  if (chapter.elderProfile == null) {
    return undefined;
  }

  const issues = lifeElderIssues({ profile: chapter.elderProfile, content: chapter.content });
  if (issues.length) {
    throw new Error(issues.join(" "));
  }

  return chapter.elderProfile;
}

/** Shared audience direction is loaded only when a prompt is constructed. */
export function lifeElderRule(): string {
  return promptText(LifePromptKey.ElderRule);
}

/** Bind a specific story to its stored narrator while keeping editorial prose private. */
export function lifeElderProfileBlock(profile: LifeElderProfile): string {
  const variables = { age: String(profile.age), gender: profile.gender, topicGroup: profile.topicGroup };
  const block = promptText(LifePromptKey.ElderProfile, variables);

  return block;
}

/** Structured profile returned by the planner, with a deterministic fallback for old provider adapters. */
export interface PlannedLifeElderProfileInput extends LifeElderProposalInput {
  /** New structured metadata must pass the persisted profile schema. */
  elderProfile?: unknown;
}

/** Validate the planner's explicit identity before it enters chapter storage. */
export function plannedLifeElderProfile(draft: PlannedLifeElderProfileInput): LifeElderProfile {
  if (draft.elderProfile !== undefined) {
    return lifeElderProfileSchema.parse(draft.elderProfile);
  }

  return proposeLifeElderProfile(draft);
}

/** Resolve only unambiguous explicit narrator roles; other characters cannot supply their gender. */
function narratorGender(text: string): LifeElderProfile["gender"] | undefined {
  const source = text.replace(LIFE_ELDER_QUOTED_SPEECH, " ");
  const male = LIFE_ELDER_MALE_NARRATOR_PATTERN.test(source);
  const female = LIFE_ELDER_FEMALE_NARRATOR_PATTERN.test(source);
  if (male === female) {
    return undefined;
  }
  if (male) {
    return "male";
  }

  return "female";
}
