import { connection } from "next/server";
import { Suspense } from "react";
import { ChannelHealthView, TodayEmptyView, TodayErrorView, TodayGroupsView, type ChannelHealthCard } from "@/app/home-sections";
import { Bone } from "@/components/skeletons";
import { channelOptions } from "@/lib/channel-filter";
import { MONETIZATION_GOAL_SUBS, readMonetizationSnapshot, withSubscribers, type MonetizationSnapshot } from "@/lib/monetization-snapshot";
import { loadTodayGroups } from "@/lib/story-flow/today-board";
import { countOwnerTasks, describeTodaySummary, type TodayGroups } from "@/lib/story-flow/today";

/** Hai kênh đang chạy và có theo dõi mốc kiếm tiền. */
const MONETIZED_CHANNELS = ["chuyen-doi", "lich-su"];

/** Mốc giờ xem khi snapshot chưa có số. */
const DEFAULT_GOAL_HOURS = 4000;

/** Số khung xương của khối việc khi đang tải. */
const SKELETON_ROWS = 4;

export default function HomePage() {
  return (
    <div className="page-wrap space-y-6">
      <header className="space-y-1">
        <h1 className="text-[26px] font-bold leading-tight">Hôm nay</h1>
        <Suspense fallback={<p className="h-6" />}>
          <TodayLead />
        </Suspense>
      </header>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_25rem]">
        <Suspense fallback={<TodaySkeleton />}>
          <TodayBoard />
        </Suspense>
        <Suspense fallback={<Bone className="h-72 w-full rounded-[14px]" />}>
          <ChannelHealthSection />
        </Suspense>
      </div>
    </div>
  );
}

/** Cách hiện ngày hôm nay: thứ, ngày/tháng theo giờ Việt Nam. */
const TODAY_FORMAT: Intl.DateTimeFormatOptions = { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" };

/**
 * Ngày hôm nay theo giờ Việt Nam.
 * @param now - bây giờ
 * @returns chữ ngày, vd "Thứ Bảy, 19/12"
 */
function todayText(now: Date): string {
  return now.toLocaleDateString("vi-VN", TODAY_FORMAT);
}

/**
 * Ba nhóm việc; lỗi đọc chỉ ghi log và trả null để trang hiện trạng thái lỗi thay vì vỡ.
 * @returns ba nhóm, hoặc null khi không đọc được
 */
async function loadGroupsOrNull(): Promise<TodayGroups | null> {
  try {
    return await loadTodayGroups();
  } catch (error) {
    console.error("home: không đọc được việc hôm nay", error);

    return null;
  }
}

/**
 * Dòng dưới tiêu đề: ngày và câu tóm tắt số việc; lỗi đọc thì chỉ còn ngày.
 * @returns dòng tóm tắt
 */
async function TodayLead() {
  await connection();
  const dateText = todayText(new Date());
  const groups = await loadGroupsOrNull();
  if (!groups) {
    return <p className="text-base text-muted">{dateText}</p>;
  }

  const summary = describeTodaySummary(groups);

  return <p className="text-base text-muted">{dateText} · {summary}</p>;
}

/**
 * Khung xương khi đang tải danh sách việc.
 * @returns khối khung xương
 */
function TodaySkeleton() {
  const rows = Array.from({ length: SKELETON_ROWS }, (_, index) => index);

  return (
    <section aria-label="Đang tải việc cần làm" aria-busy="true" className="space-y-3 rounded-[14px] border border-border bg-panel p-5">
      {rows.map((row) => <Bone key={row} className="h-16 w-full rounded-lg" />)}
    </section>
  );
}

/**
 * Khối việc cần làm: nhóm theo độ gấp; hết việc hoặc lỗi tải có trạng thái riêng.
 * @returns khối việc
 */
async function TodayBoard() {
  await connection();
  const groups = await loadGroupsOrNull();
  if (!groups) {
    return <TodayErrorView />;
  }

  const { owner } = countOwnerTasks(groups);
  const hasAnyRow = owner > 0 || groups.machine.length > 0;
  if (!hasAnyRow) {
    return <TodayEmptyView />;
  }

  return <TodayGroupsView groups={groups} now={new Date()} />;
}

/**
 * Snapshot kiếm tiền kèm số đăng ký; lỗi đọc thì coi như chưa có số.
 * @returns snapshot, rỗng khi lỗi
 */
async function readMonetizationOrEmpty(): Promise<MonetizationSnapshot> {
  try {
    return await withSubscribers(await readMonetizationSnapshot());
  } catch (error) {
    console.error("home: không đọc được snapshot kiếm tiền", error);

    return { at: null, channels: {} };
  }
}

/**
 * Sức khoẻ hai kênh đang chạy: giờ xem và đăng ký so với mốc kiếm tiền.
 * @returns khối sức khoẻ kênh
 */
async function ChannelHealthSection() {
  await connection();
  const [options, snapshot] = await Promise.all([channelOptions(MONETIZED_CHANNELS), readMonetizationOrEmpty()]);
  const monetized = options.filter((option) => MONETIZED_CHANNELS.includes(option.key));
  const toCard = (option: (typeof monetized)[number]): ChannelHealthCard => {
    const entry = snapshot.channels[option.key];
    const progress = entry?.progress;

    return {
      channel: option.key, name: option.name, hours: progress?.hours ?? null, goalHours: progress?.goalHours ?? DEFAULT_GOAL_HOURS,
      subs: entry?.subscribers ?? null, goalSubs: MONETIZATION_GOAL_SUBS,
    };
  };
  const channels = monetized.map(toCard);

  return <ChannelHealthView channels={channels} />;
}
