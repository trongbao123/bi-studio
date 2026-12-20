import { LifeElderIssue } from "./enums/LifeElderIssue.enum";
import { z } from "zod";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptText } from "@/lib/prompts/store";
import { UNICODE_FORM } from "./life-promise";
import { hasMisplacedChannelCta } from "./life-anti-template";
import { splitLifeTeaser } from "./life-teaser";
import { LifeElderTopicGroup } from "./enums/LifeElderTopicGroup.enum";
import { LIFE_ELDER_ISSUE_MESSAGES, LIFE_ELDER_ASSET_PATTERN, LIFE_ELDER_BURDEN_PATTERN, LIFE_ELDER_DEFAULT_AGE, LIFE_ELDER_FAMILY_PATTERN, LIFE_ELDER_IDENTITY_PATTERN, LIFE_ELDER_INDEPENDENCE_PATTERN, LIFE_ELDER_LOVE_PATTERN, LIFE_ELDER_MAX_AGE, LIFE_ELDER_MIN_AGE, LIFE_ELDER_QUOTED_SPEECH, LIFE_ELDER_INHERITANCE_PATTERN, LIFE_ELDER_MALE_NARRATOR_PATTERN, LIFE_ELDER_FEMALE_NARRATOR_PATTERN, LIFE_ELDER_AGE_CONTEXT_CHARS, LIFE_ELDER_HISTORICAL_AGE_SUFFIX, LIFE_ELDER_HISTORICAL_AGE_PREFIX, LIFE_ELDER_PRESENT_AGE_PATTERN, LIFE_ELDER_THIRD_PERSON_IDENTITY_PATTERN, LIFE_ELDER_FIRST_PERSON_NARRATION, LIFE_ELDER_THIRD_PERSON_PRONOUN_PATTERN, LIFE_ELDER_THIRD_PERSON_TIME_CONTEXT_CHARS, LIFE_ELDER_THIRD_PERSON_TIME_PREFIX, LIFE_ELDER_FEMALE, THIRD_PERSON_FEMALE_TITLE } from "./constants/life-elder.constant";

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
  const firstPerson = new RegExp(LIFE_ELDER_IDENTITY_PATTERN.source, LIFE_ELDER_IDENTITY_PATTERN.flags);
  const thirdPerson = new RegExp(LIFE_ELDER_THIRD_PERSON_IDENTITY_PATTERN.source, LIFE_ELDER_THIRD_PERSON_IDENTITY_PATTERN.flags);
  const firstMatches = [...body.matchAll(firstPerson)];
  const pronoun = new RegExp(LIFE_ELDER_THIRD_PERSON_PRONOUN_PATTERN.source, LIFE_ELDER_THIRD_PERSON_PRONOUN_PATTERN.flags);
  const firstPersonAt = body.search(LIFE_ELDER_FIRST_PERSON_NARRATION);
  const isCurrent = (match: RegExpExecArray) => !isHistoricalNarratorAge({ body, match });
  const isBeforeFirstPerson = (match: RegExpExecArray) => firstPersonAt < 0 || match.index < firstPersonAt;
  const isPresentThird = (match: RegExpExecArray) => isCurrent(match) && isBeforeFirstPerson(match) && !hasThirdPersonTimePrefix(body, match);
  const thirdMatches = [...body.matchAll(thirdPerson), ...body.matchAll(pronoun)].sort((left, right) => left.index - right.index);
  const currentFirst = firstMatches.filter(isCurrent);
  const currentThird = currentFirst.length > 0 ? [] : thirdMatches.filter(isPresentThird).slice(0, 1);
  const currentMatches = [...currentFirst, ...currentThird];
  const identities = currentMatches.map(match => ({ age: Number(match[2]) }));
  const identity = identities[0];
  if (!identity || identities.some(other => other.age !== identity.age)) {
    return undefined;
  }

  const gender = narratorGender(body) ?? thirdPersonGender(currentThird);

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
export function lifeElderIssueCodes({ profile, content }: LifeElderEvidenceInput): LifeElderIssue[] {
  const issues: LifeElderIssue[] = [];
  const validProfile = lifeElderProfileSchema.safeParse(profile);
  if (!validProfile.success) {
    return [LifeElderIssue.InvalidProfile];
  }

  const body = splitLifeTeaser(content).body;
  const identity = narratorIdentity(body);

  if (hasMisplacedChannelCta(body)) {
    issues.push(LifeElderIssue.ChannelCta);
  }

  if (!identity || identity.age !== profile.age) {
    issues.push(LifeElderIssue.NarratorAge);
  }
  if (!identity?.gender || identity.gender !== profile.gender) {
    issues.push(LifeElderIssue.NarratorGender);
  }
  if (!LIFE_ELDER_FAMILY_PATTERN.test(body)) {
    issues.push(LifeElderIssue.Family);
  }
  if (!LIFE_ELDER_ASSET_PATTERN.test(body)) {
    issues.push(LifeElderIssue.Asset);
  }

  return issues;
}

/** Resolve diagnostics for Doctor feedback and owner-facing messages. */
export function lifeElderIssues(input: LifeElderEvidenceInput): string[] {
  return lifeElderIssueCodes(input).map(code => LIFE_ELDER_ISSUE_MESSAGES[code]);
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

/** Editorial diagnostics cannot prevent rendering an owner-approved chapter. */
export function lifeElderNarrator(chapter: LifeElderNarratorInput): LifeElderProfile | undefined {
  if (chapter.elderProfile == null) {
    return undefined;
  }

  const profile = lifeElderProfileSchema.safeParse(chapter.elderProfile);
  if (!profile.success) {
    console.warn("Hồ sơ người kể không hợp lệ, dùng người kể của bộ truyện.");
    return undefined;
  }

  const issues = lifeElderIssueCodes({ profile: profile.data, content: chapter.content });
  if (issues.length) {
    console.warn("Lời kể chưa xác nhận đủ hồ sơ, dùng người kể đã lưu.", issues);
  }

  return profile.data;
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

/** Chương và hồ sơ (nếu có) cần để biết "tôi" trong thân truyện là ai. */
export interface FemaleFirstPersonInput {
  /** Nội dung chương gốc. */
  content: string;
  /** Hồ sơ nhân vật chính; vắng thì chỉ dựa vào từ chỉ giới trong thân truyện. */
  profile?: LifeElderProfile | null;
}

/**
 * Thân truyện xưng "tôi" ngoài thoại mà "tôi" là nhân vật nữ: người dẫn chuyện của kênh là nam nên không đọc được chương này.
 * Từ chỉ giới trong thân thắng hồ sơ; ngôi ba ("Bà Lài lặng lẽ…") và "tôi" nằm trong ngoặc thoại không tính.
 * @param input - chương gốc và hồ sơ nhân vật chính (nếu có)
 * @returns true khi chương cần viết lại sang ngôi ba trước khi dựng
 */
export function hasFemaleFirstPersonNarration({ content, profile }: FemaleFirstPersonInput): boolean {
  const body = splitLifeTeaser(content).body.normalize(UNICODE_FORM);
  const spoken = body.replace(LIFE_ELDER_QUOTED_SPEECH, " ");
  const speaksAsI = LIFE_ELDER_FIRST_PERSON_NARRATION.test(spoken);
  const gender = narratorGender(body) ?? profile?.gender;

  return speaksAsI && gender === LIFE_ELDER_FEMALE;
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

/** Mốc tuổi ngôi ba đứng ngay sau từ chỉ thời điểm quá khứ ("Năm bà Lân 20 tuổi"). */
function hasThirdPersonTimePrefix(body: string, match: RegExpExecArray): boolean {
  if (LIFE_ELDER_PRESENT_AGE_PATTERN.test(match[0])) {
    return false;
  }

  const start = Math.max(0, match.index - LIFE_ELDER_THIRD_PERSON_TIME_CONTEXT_CHARS);
  const before = body.slice(start, match.index);

  return LIFE_ELDER_THIRD_PERSON_TIME_PREFIX.test(before);
}

/** Giới tính từ danh xưng ngôi thứ ba; chỉ khi mọi lần nêu tuổi cùng một danh xưng. */
function thirdPersonGender(matches: readonly RegExpExecArray[]): LifeElderProfile["gender"] | undefined {
  const titles = matches.map(match => match[1].toLowerCase());
  const genderList = titles.map(genderOfTitle);
  const genders = new Set(genderList);
  if (genders.size !== 1) {
    return undefined;
  }

  const [gender] = genders;

  return gender;
}

/** Danh xưng "bà" là nữ, còn lại ("ông") là nam. */
function genderOfTitle(title: string): LifeElderProfile["gender"] {
  if (title === THIRD_PERSON_FEMALE_TITLE) {
    return "female";
  }

  return "male";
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

/** Local clause context surrounding one syntactic self-age statement. */
interface NarratorAgeContext {
  /** Original unquoted body. */
  body: string;
  /** Original match position before context is sliced. */
  match: RegExpExecArray;
}

/** Exclude only expressly historical ages; contradictory present statements remain comparable. */
function isHistoricalNarratorAge({ body, match }: NarratorAgeContext): boolean {
  const present = LIFE_ELDER_PRESENT_AGE_PATTERN.test(match[0]);
  if (present) {
    return false;
  }

  const beforeStart = Math.max(0, match.index - LIFE_ELDER_AGE_CONTEXT_CHARS);
  const afterStart = match.index + match[0].length;
  const before = body.slice(beforeStart, match.index);
  const after = body.slice(afterStart, afterStart + LIFE_ELDER_AGE_CONTEXT_CHARS);
  const historical = LIFE_ELDER_HISTORICAL_AGE_SUFFIX.test(after) || LIFE_ELDER_HISTORICAL_AGE_PREFIX.test(before);

  return historical;
}
