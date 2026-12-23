import { BULLETIN_NAMES, OPENING_HEADLINES, SCENE_LABELS } from "./constants/scene.constant";
import { DEFAULT_THEME } from "./constants/team-kits.constant";
import { FootballSceneKind } from "./enums/FootballSceneKind.enum";
import { boardContent } from "./scene-boards";
import { emptyContent, type SceneContent, type SceneMaker, type SceneMatch, type SegmentPart } from "./scene-content";
import { sceneFacts, teamsNamed } from "./scene-facts";
import { isShowableFigure } from "./scene-figures";
import type { FootballNarrationSegment, FootballSceneStory, FootballScriptInput } from "./scene-input";
import { matchSpoken, playedMatches, storyMatches } from "./scene-meetings";
import { fallbackStory, headlineContent, pictureContent, storyView, type StoryView } from "./scene-story";
import { bulletinDate, withoutScores } from "./scene-text";

/** Đoạn lời cần chia hình: kịch bản, đoạn và các khúc cảnh theo giọng đọc. */
export interface SegmentPlan {
  /** Kịch bản. */
  input: FootballScriptInput;
  /** Đoạn đang đọc. */
  segment: FootballNarrationSegment;
  /** Các khúc cảnh của đoạn. */
  parts: SegmentPart[];
}

interface MatchStory {
  matches: SceneMatch[];
  view: StoryView;
  parts: SegmentPart[];
}

interface Opening {
  input: FootballScriptInput;
  views: StoryView[];
  spoken: StoryView;
}

interface Teaser extends Opening {
  team: string | undefined;
  fallback: SceneMaker;
}

function fixed(scene: SceneContent): SceneMaker {
  return () => scene;
}

/** Nhìn một đoạn không gắn tin nào: nhãn bản tin, màu chung. */
export function plainView({ title, text }: { title: string; text: string }): StoryView {
  const story = { storyIds: [], headline: title, outlets: [], transfer: "" };
  const view = storyView({ story, text });

  return { ...view, badge: SCENE_LABELS.news, theme: DEFAULT_THEME };
}

function statesNumber(text: string): boolean {
  const { figure, rank } = sceneFacts(text);
  if (rank?.team) {
    return true;
  }
  if (!figure?.team) {
    return false;
  }

  return isShowableFigure(figure);
}

const matchTitle = ({ home, away }: SceneMatch) => `${home} – ${away}`;

function aboutMatch({ view, match }: { view: StoryView; match: SceneMatch }): StoryView {
  const teams = match.teams ?? [];
  const facts = { ...view.facts, teams };
  const title = matchTitle(match);

  return { ...view, facts, title };
}

function matchStoryMakers({ matches, view, parts }: MatchStory): SceneMaker[] {
  const shown = new Set<SceneMatch>();
  const makers: SceneMaker[] = [];
  let [focus] = matches;
  for (const [at, part] of parts.entries()) {
    focus = matchSpoken({ text: part.text, matches }) ?? focus;
    const unseen = !shown.has(focus) && !statesNumber(part.text);
    if (at === 0 || unseen) {
      shown.add(focus);
      const board = boardContent({ match: focus, theme: view.theme });
      makers.push(fixed(board));
    } else {
      const focused = matches.length > 1 ? aboutMatch({ view, match: focus }) : view;
      makers.push(pictureContent(focused));
    }
  }

  return makers;
}

function storyOf({ input, segment }: SegmentPlan): FootballSceneStory {
  const found = input.stories.find((story) => story.storyIds.some((id) => segment.storyIds.includes(id)));
  const { storyIds, text } = segment;

  return found ?? fallbackStory({ storyIds, text });
}

function toldMatches({ plan, story, view }: { plan: SegmentPlan; story: FootballSceneStory; view: StoryView }): SceneMatch[] {
  const sober = view.grave || view.transfer;
  if (sober || story.court) {
    return [];
  }

  const text = `${story.headline}. ${plan.segment.text}`;
  const matches = playedMatches(plan.input);

  return storyMatches({ text, matches });
}

/** Cảnh của một tin. */
export function storyMakers(plan: SegmentPlan): (at: number) => SceneMaker {
  const story = storyOf(plan);
  const view = storyView({ story, text: plan.segment.text });
  const matches = toldMatches({ plan, story, view });
  if (matches.length > 0) {
    const makers = matchStoryMakers({ matches, view, parts: plan.parts });

    return (at) => makers[at];
  }

  const lead = headlineContent(view);
  const picture = pictureContent(view);

  return (at) => (at === 0 ? lead : picture);
}

function introMaker({ input, views, spoken }: Opening): SceneMaker {
  const view = views.at(0) ?? spoken;
  const title = BULLETIN_NAMES[input.edition];
  const body = withoutScores(input.title);
  const note = bulletinDate(input.date);
  const lead = headlineContent(view);

  return (request) => {
    const { art } = lead(request);
    const base = emptyContent({ kind: FootballSceneKind.INTRO, theme: view.theme });

    return { ...base, art, title, body, note };
  };
}

function teaserMaker({ team, fallback, views, spoken }: Teaser): SceneMaker {
  if (!team) {
    return fallback;
  }

  const about = views.find((view) => teamsNamed(view.title).includes(team));

  return pictureContent(about ?? spoken);
}

/** Cảnh mở đầu: tên bản tin rồi hình theo đúng đội, đúng trận mà từng câu nêu. */
export function openingMakers({ input, segment, parts }: SegmentPlan): (at: number) => SceneMaker {
  const heaviest = input.stories.slice(0, OPENING_HEADLINES);
  const views = heaviest.map((story) => storyView({ story, text: story.headline }));
  const spoken = plainView({ title: BULLETIN_NAMES[input.edition], text: segment.text });
  const opening = { input, views, spoken };
  const teasers = views.flatMap((view) => [headlineContent(view), pictureContent(view)]);
  const rest = teasers.length ? teasers : [pictureContent(spoken)];
  const matches = playedMatches(input);
  const shown = new Set<SceneMatch>();
  const makers = [introMaker(opening)];
  for (const [at, part] of parts.slice(1).entries()) {
    const match = matchSpoken({ text: part.text, matches });
    const unseen = match !== undefined && !shown.has(match);
    if (unseen && !statesNumber(part.text)) {
      shown.add(match);
      const board = boardContent({ match });
      makers.push(fixed(board));
    } else {
      const team = teamsNamed(part.text).at(0);
      const fallback = rest[at % rest.length];
      const maker = teaserMaker({ ...opening, team, fallback });
      makers.push(maker);
    }
  }

  return (at) => makers[at];
}
