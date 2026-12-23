import { DEFAULT_THEME, MUTED_THEME, PALE_PRIMARIES, REGION_LABELS, REGION_THEMES, TEAM_KITS } from "./constants/team-kits.constant";
import { SCENE_LABELS, TRANSFER_STATES } from "./constants/scene.constant";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import { SensitivityLevel } from "./enums/SensitivityLevel.enum";
import { chooseArt, type ArtChoice, type ArtContext } from "./scene-art-choice";
import { emptyContent, type SceneMaker } from "./scene-content";
import { leadingTeams, sceneFacts, teamsNamed, transferMove, type SceneFacts, type TransferMove } from "./scene-facts";
import type { FootballSceneStory } from "./scene-input";
import { keyPoint, withoutScores } from "./scene-text";

const MAX_HEADLINE_SHIRTS = 2;
const SPEECH_PREFIXES = /^(?:(?:tin đồn|tin chưa xác nhận|tin chuyển nhượng)\s*:\s*)+/iu;
const TRANSFERS: readonly string[] = [TRANSFER_STATES.done, TRANSFER_STATES.rumour, TRANSFER_STATES.unclear];

/** Một tin nhìn từ phía hình: nhãn, màu và điều được phép vẽ. */
export interface StoryView {
  /** Tít không kèm nhãn lời đọc. */
  title: string;
  /** Nhãn góc. */
  badge: string;
  /** Nguồn hiện trên mọi cảnh của tin chưa chính thức. */
  note: string;
  /** Nguồn hiện ở cảnh tít. */
  sources: string;
  /** Màu chủ đạo. */
  theme: string;
  /** Tin chưa chính thức. */
  unofficial: boolean;
  /** Điều cả đoạn và tít nêu. */
  facts: SceneFacts;
  /** Hướng chuyển nhượng của cả đoạn. */
  move: TransferMove | null;
  /** Tin chuyển nhượng. */
  transfer: boolean;
  /** Tin đau buồn. */
  grave: boolean;
}

function isUnofficial({ transfer, unconfirmed }: FootballSceneStory): boolean {
  const unsettled = transfer === TRANSFER_STATES.rumour || transfer === TRANSFER_STATES.unclear;

  const flagged = unconfirmed ?? false;

  return unsettled || flagged;
}

function badgeOf({ story, unofficial }: { story: FootballSceneStory; unofficial: boolean }): string {
  if (unofficial) {
    return story.transfer === TRANSFER_STATES.rumour ? SCENE_LABELS.rumour : SCENE_LABELS.unclear;
  }
  if (story.transfer === TRANSFER_STATES.done) {
    return SCENE_LABELS.transfer;
  }

  return REGION_LABELS[story.region ?? ""] ?? SCENE_LABELS.news;
}

function themeOf({ story, muted }: { story: FootballSceneStory; muted: boolean }): string {
  if (muted) {
    return MUTED_THEME;
  }

  const [team] = teamsNamed(story.headline);
  const club = clubColor(team);

  return club ?? regionColor(story.region);
}

function regionColor(region = ""): string {
  return REGION_THEMES[region] ?? DEFAULT_THEME;
}

function clubColor(team: string | undefined): string | undefined {
  const kit = team ? TEAM_KITS[team] : undefined;
  if (!kit) {
    return undefined;
  }

  return PALE_PRIMARIES.includes(kit.primary) ? kit.secondary : kit.primary;
}

function sourceLine({ outlets, prefix }: { outlets: string[]; prefix: string }): string {
  if (outlets.length === 0) {
    return "";
  }

  const names = outlets.join(", ");

  return `${prefix} ${names}`;
}

function factsOf({ story, text }: { story: FootballSceneStory; text: string }): SceneFacts {
  const teams = leadingTeams(`${story.headline}. ${text}`);
  const headline = sceneFacts(story.headline);
  if (!story.court) {
    return { ...headline, teams };
  }

  const rest = headline.topics.filter((topic) => topic !== FootballSceneKind.GAVEL);

  return { ...headline, teams, topics: [FootballSceneKind.GAVEL, ...rest] };
}

/** Suy ra cách vẽ một tin chỉ từ tít, nhãn biên tập đã lưu và lời đoạn. */
export function storyView({ story, text }: { story: FootballSceneStory; text: string }): StoryView {
  const unofficial = isUnofficial(story);
  const grave = story.sensitivity === SensitivityLevel.GRAVE;
  const transfer = TRANSFERS.includes(story.transfer);
  const court = story.court ?? false;
  const muted = grave || court;
  const bare = story.headline.replace(SPEECH_PREFIXES, "");
  const title = withoutScores(bare);
  const badge = badgeOf({ story, unofficial });
  const prefix = unofficial ? SCENE_LABELS.accordingTo : SCENE_LABELS.sources;
  const sources = sourceLine({ outlets: story.outlets, prefix });
  const note = unofficial ? sources : "";
  const theme = themeOf({ story, muted });
  const facts = factsOf({ story, text });
  const move = transfer ? (transferMove(text) ?? transferMove(story.headline)) : null;

  return { title, badge, note, sources, theme, unofficial, facts, move, transfer, grave };
}

/** Tin không có trong danh sách biên tập: tít lấy từ lời đọc, không đoán nhãn. */
export function fallbackStory({ storyIds, text }: { storyIds: string[]; text: string }): FootballSceneStory {
  const headline = keyPoint(text);

  return { storyIds, headline, outlets: [], transfer: "" };
}

function contextOf({ view, spoken, spokenMove }: { view: StoryView; spoken: SceneFacts; spokenMove: TransferMove | null }): ArtContext {
  const { facts: story, move: storyMove, unofficial, grave } = view;

  return { spoken, story, spokenMove, storyMove, unofficial, grave };
}

function clubPicture(view: StoryView): ArtChoice | null {
  const named = teamsNamed(view.title);
  if (view.grave || named.length === 0) {
    return null;
  }

  const teams = named.slice(0, MAX_HEADLINE_SHIRTS);
  const art = { teams, dashed: view.unofficial, from: view.move?.from, to: view.move?.to };
  const kind = view.move ? FootballSceneKind.TRANSFER : FootballSceneKind.SHIRTS;

  return { kind, art };
}

/** Cảnh tít: tên tin lớn kèm hình chỉ lấy từ tít, đội nêu trong tít đi trước. */
export function headlineContent(view: StoryView): SceneMaker {
  const kind = view.unofficial ? FootballSceneKind.RUMOUR : FootballSceneKind.HEADLINE;
  const spoken = sceneFacts(view.title);
  const context = contextOf({ view, spoken, spokenMove: view.move });
  const clubs = clubPicture(view);

  return ({ history }) => {
    const choice = clubs ?? chooseArt({ context, history });
    const art = { ...choice.art, icon: choice.kind };
    const base = emptyContent({ kind, theme: view.theme });

    return { ...base, art, badge: view.badge, title: view.title, note: view.sources };
  };
}

/** Cảnh hình theo câu đang đọc. */
export function pictureContent(view: StoryView): SceneMaker {
  return ({ part, history }) => {
    const spoken = sceneFacts(part.text);
    const spokenMove = view.transfer ? transferMove(part.text) : null;
    const context = contextOf({ view, spoken, spokenMove });
    const choice = chooseArt({ context, history });
    const base = emptyContent({ kind: choice.kind, theme: view.theme });
    const note = choice.kind === FootballSceneKind.QUOTE ? view.sources : view.note;

    return { ...base, art: choice.art, badge: view.badge, title: view.title, note };
  };
}
