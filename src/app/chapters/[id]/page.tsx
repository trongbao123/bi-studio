import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Hourglass } from "lucide-react";
import { Suspense } from "react";
import { saveChapterAction } from "@/app/actions";
import { ChapterToolForm } from "@/components/chapter-tool-form";
import { HistoryDossier } from "@/components/history-dossier";
import { OwnerFeedback } from "@/components/owner-feedback";
import { loadChapterWorkspace, type ChapterWorkspace } from "@/lib/story/chapter-workspace-query";
import { actionsRunsUrl } from "@/lib/flow/video-tools";
import { parseId } from "@/lib/params";
import { ensurePromptPack } from "@/lib/prompts/store";
import { LifePromptKey } from "@/lib/prompts/enums/LifePromptKey.enum";
import { promptList } from "@/lib/prompts/store";
import {
  actLabels, actStates, actWordProgress, activeActNumber, groupBeatsIntoActs, outlineParts, paragraphActStarts,
} from "@/lib/story/chapter-acts";
import { chapterCast } from "@/lib/story/chapter-cast";
import { chapterFlowSteps } from "@/lib/story/chapter-flow";
import { chapterListSummary, chapterListWindow, chapterNeighbours } from "@/lib/story/chapter-list";
import {
  canUseWebWrite, chapterMenuItems, chapterPageState, chapterProgressNote, chapterPrimaryAction, canEditChapter, sideTabOf, stageViewOf, type ChapterProgressSnapshot,
} from "@/lib/story/chapter-page-state";
import { CHAPTER_REWRITE_MESSAGES, CHAPTER_LEGACY_REWRITE_MESSAGE } from "@/lib/story/constants/chapter-rewrite.constant";
import { CHAPTER_STATE_CHIPS } from "@/lib/story/constants/chapter-page.constant";
import { ChapterPageState } from "@/lib/story/enums/ChapterPageState.enum";
import { LifeElderRewriteState } from "@/lib/story/enums/LifeElderRewriteState.enum";
import { WriteProgressStatus } from "@/lib/story/enums/WriteProgressStatus.enum";
import { approvalBlockedReason, isHistoryStory } from "@/lib/story/history";
import { currentLifeBible } from "@/lib/story/life-bible";
import { isLifeStory } from "@/lib/story/life";
import { readLifeTarget } from "@/lib/story/life-target";
import { LIFE_ACT_SHARES, lifeActWords } from "@/lib/story/life-direction";
import { manualPromptOf } from "@/lib/story/service";
import { splitParagraphs } from "@/lib/story/paragraphs";
import { wordCount } from "@/lib/story/prompts";
import { architectDryAction, rescoreChapterAction } from "./actions";
import { ActTimeline } from "./act-timeline";
import { ChapterActCards } from "./chapter-act-cards";
import { ChapterCastPanel } from "./chapter-cast-panel";
import { ChapterFlowBar } from "./chapter-flow-bar";
import { ChapterNavProvider } from "./chapter-nav";
import { ChapterNoticeBar } from "./chapter-notice";
import { ChapterOutlineTable } from "./chapter-outline-table";
import { ChapterSidePanel } from "./chapter-side-panel";
import { ChapterSidebar } from "./chapter-sidebar";
import { ChapterSkeleton } from "./chapter-skeleton";
import { ChapterStage } from "./chapter-stage";
import { ChapterTopBar } from "./chapter-top-bar";
import { chapterDisplayFont, chapterReadFont } from "./chapter-fonts";
import type { ActView } from "./chapter-view";
import { DoctorEmpty, DoctorPanel, DoctorRounds } from "./doctor-panel";
import { OutlineBrief } from "./outline-brief";
import { ScriptRecovery } from "./script-recovery";
import { WebWritePanel } from "./web-write-panel";
import { withoutSharedWriting } from "@/lib/football/edition-review";
import { hasOwnRenderer } from "@/lib/football/football-story";
import "./chapter.css";

export const maxDuration = 300;

/** Lớp biến chữ của trang chương. */
const FONT_CLASSES = `${chapterDisplayFont.variable} ${chapterReadFont.variable}`;

/** Nhãn dòng Lời hứa trong dàn ý, so sánh không phân biệt hoa thường. */
const PROMISE_LABEL = "lời hứa";

/**
 * Trang chương: thanh trên, dải quy trình, ba cột (chương / nội dung / công cụ) và timeline 5 hồi.
 * @param props - Tham số đường dẫn và truy vấn `?view=` `?tab=`.
 * @returns Trang chương với khung xương khi đang tải.
 */
export default function ChapterPage({ params, searchParams }: PageProps<"/chapters/[id]">) {
  return (
    <Suspense fallback={<ChapterSkeleton />}>
      <ChapterDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Đọc dữ liệu chương rồi dựng bố cục theo trạng thái.
 * @param props - Tham số đường dẫn và truy vấn.
 * @returns Trang chương đầy đủ.
 */
async function ChapterDetail({ params, searchParams }: { params: PageProps<"/chapters/[id]">["params"]; searchParams: PageProps<"/chapters/[id]">["searchParams"] }) {
  await connection();
  await ensurePromptPack();
  const [{ id: rawId }, query] = await Promise.all([params, searchParams]);
  const workspace = await loadChapterWorkspace(parseId(rawId));
  if (!workspace) {
    notFound();
  }

  const hasStarted = workspace.chapter.content.trim() !== "";
  const targetWords = await readLifeTarget({ chapterId: workspace.chapter.id, hasStarted });

  return <ChapterWorkspaceView workspace={workspace} targetWords={targetWords} view={query.view} tab={query.tab} />;
}

/**
 * Bóc Lời hứa ra khỏi các dòng facts của dàn ý.
 * @param facts - Facts đã đưa Lời hứa lên đầu.
 * @returns Lời hứa và các dòng còn lại.
 */
function splitPromise(facts: ReturnType<typeof outlineParts>["facts"]): { promise: string | null; rest: ReturnType<typeof outlineParts>["facts"] } {
  const [first, ...rest] = facts;
  const isPromise = first !== undefined && first.label.normalize("NFC").toLowerCase() === PROMISE_LABEL;

  return isPromise ? { promise: first.value, rest } : { promise: null, rest: facts };
}

/**
 * Gộp số từ, trạng thái, nhãn và nhịp của năm hồi thành một danh sách cho mọi khối giao diện.
 * @param workspace - Dữ liệu chương.
 * @param facts - Trạng thái trang và số từ đang viết.
 * @returns Năm hồi, cùng hồi đang viết.
 */
function buildActViews(workspace: ChapterWorkspace, facts: { writing: boolean; finished: boolean; paragraphs: string[]; liveWords: number; targetWords: number }): { acts: ActView[]; activeAct: number } {
  const { chapter, doctor } = workspace;
  const bible = currentLifeBible(chapter);
  const outline = outlineParts(chapter.outline);
  const progress = actWordProgress({ paragraphs: facts.paragraphs, writtenWords: facts.liveWords, targetWords: facts.targetWords, finished: facts.finished });
  const weakestAct = facts.writing ? null : doctor?.weakestAct ?? null;
  const states = actStates({ progress, writing: facts.writing, weakestAct });
  const grouped = groupBeatsIntoActs(outline.beats, bible?.acts ?? null);
  const goals = bible ? bible.acts.map((entry) => ({ act: entry.act, goal: entry.goal })) : null;
  const labels = actLabels(goals, promptList(LifePromptKey.ActNames));
  const targets = lifeActWords(facts.targetWords);
  const toView = (_share: number, index: number): ActView => ({
    act: index + 1, label: labels[index], share: LIFE_ACT_SHARES[index], written: progress[index].written, target: targets[index],
    state: states[index], beats: grouped[index].beats,
  });
  const live = actWordProgress({ paragraphs: [], writtenWords: facts.liveWords, targetWords: facts.targetWords, finished: false });
  const acts = LIFE_ACT_SHARES.map(toView);
  const activeAct = activeActNumber(live);

  return { acts, activeAct };
}

/**
 * Banner chờ viết lại đặt ở đầu cột giữa.
 * @param props - Video đang giữ để viết lại.
 * @returns Banner kèm lý do và nhận xét mở đầu.
 */
function RewriteBanner({ video }: { video: NonNullable<ChapterWorkspace["video"]> }) {
  const awaitingOwnerApproval = video.rewriteState === LifeElderRewriteState.AwaitingApproval;
  const message = CHAPTER_REWRITE_MESSAGES[video.rewriteState as LifeElderRewriteState] ?? CHAPTER_LEGACY_REWRITE_MESSAGE;
  const banner = (
    <section aria-label="Đang chờ viết lại" className="ch-strip" style={{ borderColor: "color-mix(in srgb, var(--warn) 40%, transparent)", background: "color-mix(in srgb, var(--warn) 8%, var(--ch-panel))" }}>
      <Hourglass size={20} aria-hidden="true" style={{ color: "var(--warn)" }} />
      <div>
        <p className="t1" style={{ margin: 0 }}>{awaitingOwnerApproval ? "Chờ chủ kênh duyệt, chưa dựng" : "Đang chờ viết lại, chưa dựng"}</p>
        <p className="t2" style={{ margin: "2px 0 0" }}>{message}</p>
        {awaitingOwnerApproval && video.elderOpeningWarning && <p className="t2" style={{ margin: "var(--ch-s2) 0 0" }}><b>Nhận xét mở đầu</b> {video.elderOpeningWarning}</p>}
      </div>
    </section>
  );

  return banner;
}

function chapterChoices({ series, facts }: { series: ChapterWorkspace["series"]; facts: Parameters<typeof chapterPrimaryAction>[0] }) {
  const ownRenderer = hasOwnRenderer(series);
  const chosenAction = chapterPrimaryAction(facts);
  const primary = withoutSharedWriting({ action: chosenAction, football: ownRenderer });
  const offersWebWrite = !ownRenderer && canUseWebWrite(facts.state);

  return { ownRenderer, primary, offersWebWrite };
}

/**
 * Bố cục trang chương đã có dữ liệu.
 * @param props - Dữ liệu chương và giá trị thô của `?view=` `?tab=`.
 * @returns Cây giao diện ba cột.
 */
function ChapterWorkspaceView({ workspace, targetWords, view, tab }: { workspace: ChapterWorkspace; targetWords: number; view: string | string[] | undefined; tab: string | string[] | undefined }) {
  const now = workspace.loadedAt;
  const { chapter, series, rows, video, videoFlow, doctor, progress, previous } = workspace;
  const isLife = isLifeStory(series);
  const isHistory = isHistoryStory(series);
  const hasContent = chapter.content.trim() !== "";
  const approved = chapter.status === "approved";
  const snapshot: ChapterProgressSnapshot | null = progress
    ? { status: progress.status, updatedAt: progress.updatedAt, partIndex: progress.partIndex, partTotal: progress.partTotal, reason: progress.reason }
    : null;
  const heldEditable = approved && Boolean(video?.editableChapter) && Boolean(chapter.elderProfile);
  const state = chapterPageState({ status: chapter.status, chapterUpdatedAt: chapter.updatedAt, progress: snapshot, heldEditable, now });
  const videoId = video?.id ?? null;
  const liveWords = progress?.words ?? 0;
  const writing = state === ChapterPageState.Writing;
  const blockedReason = isHistory ? approvalBlockedReason(chapter) : null;
  const { ownRenderer, primary, offersWebWrite } = chapterChoices({ series, facts: { state, hasContent, blockedReason, videoId, progress: snapshot } });
  const menuItems = chapterMenuItems({ state, primaryKind: primary.kind, videoId });
  const contentWords = wordCount(chapter.content);
  const words = writing ? Math.max(contentWords, liveWords) : contentWords;
  const paragraphs = splitParagraphs(chapter.content);
  const outline = outlineParts(chapter.outline);
  const { promise, rest: facts } = splitPromise(outline.facts);
  const bible = isLife ? currentLifeBible(chapter) : null;
  const built = isLife ? buildActViews(workspace, { writing, finished: hasContent && !writing, paragraphs, liveWords, targetWords }) : null;
  const acts = built?.acts ?? null;
  const beats = outline.beats.map((beat) => beat.text);
  const actStarts = isLife && hasContent ? paragraphActStarts(paragraphs) : [];
  const actNames = acts ? acts.map((entry) => entry.label) : [];
  const { previous: previousChapter, next: nextChapter } = chapterNeighbours(rows, chapter.id);
  const chip = CHAPTER_STATE_CHIPS[state];
  const prompt = approved ? null : manualPromptOf(series, previous, chapter);
  const actionsUrl = actionsRunsUrl(process.env.GH_REPO);
  const progressNote = chapterProgressNote({ state, progress: snapshot, chapterUpdatedAt: chapter.updatedAt });
  const writtenAt = progress?.status === WriteProgressStatus.Done ? progress.updatedAt : null;
  const flowProgress = progress ? { startedAt: progress.startedAt, updatedAt: progress.updatedAt } : null;
  const activeAct = built?.activeAct ?? null;
  const doctorScore = doctor?.score ?? null;
  const steps = chapterFlowSteps({
    state, isLife, hasContent, chapterCreatedAt: chapter.createdAt, chapterUpdatedAt: chapter.updatedAt,
    writtenAt, progress: flowProgress, activeAct, doctorScore, video: videoFlow, now,
  });

  const banner = video?.rewriteHeld ? <RewriteBanner video={video} /> : null;

  const feedbackPanel = (
    <>
      <div className="ch-sec ch-pad">
        <div className="ch-sec-h"><h2 className="t1">Điểm Script Doctor</h2></div>
        {writing && <DoctorRounds scores={progress?.doctorScores ?? []} />}
        {!writing && doctor && <DoctorPanel doctor={doctor} />}
        {!writing && !doctor && <DoctorEmpty />}
      </div>
      {!ownRenderer && <div className="ch-sec ch-pad"><OwnerFeedback chapterId={chapter.id} /></div>}
    </>
  );

  const toolsPanel = (
    <>
      {offersWebWrite && <div className="ch-sec ch-pad"><WebWritePanel chapterId={chapter.id} prompt={prompt ?? ""} hasContent={hasContent} /></div>}
      {isLife && hasContent && (
        <div className="ch-sec ch-pad">
          <div className="ch-sec-h"><h2 className="t1">Công cụ kịch bản</h2><span className="t3">Chuyện đời</span></div>
          <div className="ch-stack">
            <ChapterToolForm
              action={rescoreChapterAction.bind(null, chapter.id)}
              label="Chấm lại kịch bản" pendingLabel="Đang gửi lệnh…" actionsUrl={actionsUrl}
              hint="Script Doctor chấm lại bản hiện tại, không sửa truyện."
              confirmText="Chấm lại kịch bản của chương này bằng Script Doctor?"
            />
            <ChapterToolForm
              action={architectDryAction.bind(null, chapter.id)}
              label="Chạy thử Story Architect" pendingLabel="Đang gửi lệnh…" actionsUrl={actionsUrl}
              hint="Xem Architect sẽ chọn hướng nào cho chương; không lưu gì vào truyện."
              confirmText="Chạy thử Story Architect cho chương này? Chỉ xem kết quả, không lưu."
            />
          </div>
        </div>
      )}
      {isHistory && <div className="ch-sec ch-pad"><HistoryDossier chapterId={chapter.id} dossier={chapter.dossier} issues={chapter.factIssues} approved={approved} /></div>}
    </>
  );

  const cards = (
    <>
      {state === ChapterPageState.Outline && (
        <div className="ch-page" style={{ marginBottom: 0 }}>
          <h1>{chapter.title}</h1>
          <div className="ch-meta t2"><span>Chương {chapter.number}</span><span>Chưa viết</span></div>
          <OutlineBrief promise={promise} facts={facts} open />
        </div>
      )}
      <ChapterActCards acts={acts} beats={beats} />
    </>
  );

  return (
    <ChapterNavProvider initialView={stageViewOf(view, chapter.status)} initialTab={sideTabOf(tab, chapter.status)} state={state} fontClassName={FONT_CLASSES}>
      <ChapterTopBar
        chapterId={chapter.id} number={chapter.number} seriesId={series.id} seriesTitle={series.title} state={state} words={words}
        previous={previousChapter && { id: previousChapter.id, number: previousChapter.number }} next={nextChapter && { id: nextChapter.id, number: nextChapter.number }}
        primary={primary} menuItems={menuItems} videoId={videoId}
      />
      <ChapterNoticeBar />
      <ChapterFlowBar steps={steps} />
      <div className="ch-work">
        <aside className="ch-col ch-left" aria-label="Chương của truyện">
          <ChapterSidebar rows={chapterListWindow(rows, chapter.id)} currentId={chapter.id} summary={chapterListSummary(rows)} acts={acts} current={{ label: chip.label, tone: chip.tone, words }} />
        </aside>
        <section className="ch-stage" aria-label="Nội dung chương">
          <ChapterStage
            chapterId={chapter.id} state={state} defaultView={stageViewOf(view, chapter.status)} canEdit={canEditChapter(state)} words={words}
            title={chapter.title} outline={chapter.outline} content={chapter.content} summary={chapter.summary} seriesTitle={series.title} chapterNumber={chapter.number}
            promise={promise} facts={facts} actStarts={actStarts} actNames={actNames} saveAction={saveChapterAction.bind(null, chapter.id)}
            cards={cards} outlineTable={<ChapterOutlineTable acts={acts} beats={beats} totalWords={words} />}
            banner={banner} heldEditor={state === ChapterPageState.Held && video ? <ScriptRecovery chapter={chapter} videoId={video.id} actLabels={actNames} holdReason={video.holdReason} /> : null}
            note={progressNote} formKey={chapter.updatedAt.toISOString()}
          />
        </section>
        <aside className="ch-col ch-right" aria-label="Công cụ chương">
          <ChapterSidePanel
            chapterId={chapter.id} defaultTab={sideTabOf(tab, chapter.status)}
            cast={<ChapterCastPanel cast={chapterCast({ title: chapter.title, outline: chapter.outline, bible })} />}
            feedback={feedbackPanel} tools={toolsPanel}
          />
        </aside>
      </div>
      {acts && <ActTimeline acts={acts} totalWords={words} targetWords={targetWords} />}
    </ChapterNavProvider>
  );
}
