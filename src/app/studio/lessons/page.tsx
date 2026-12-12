import Link from "next/link";
import { connection } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { EmptyNote } from "@/components/ui/empty-note";
import { BUTTON_CLASS } from "@/components/ui/field-classes";
import { PageHeader } from "@/components/ui/page-header";
import { db } from "@/db";
import { crewLessons } from "@/db/schema";
import { isCrewRoleId, roleById, ROSTER } from "@/lib/crew/roster";

const LESSON_LIMIT = 100;
const SELECT_CLASS = "min-h-12 w-full rounded-xl border border-border bg-surface-1 px-3 text-base";
const LESSON_STATUS: Record<string, { label: string; tone: ChipTone }> = {
  trial: { label: "Đang thử", tone: "warn" },
  active: { label: "Đang dùng", tone: "ok" },
  retired: { label: "Đã bỏ", tone: "idle" },
};

export default async function LessonsPage({ searchParams }: PageProps<"/studio/lessons">) {
  await connection();
  const { status, role } = await searchParams;
  const roleFilter = typeof role === "string" && isCrewRoleId(role) ? role : undefined;
  const statusFilter = status === "trial" || status === "active" || status === "retired" ? status : undefined;
  const lessons = await db().select().from(crewLessons).where(and(
    roleFilter ? eq(crewLessons.role, roleFilter) : undefined,
    statusFilter ? eq(crewLessons.status, statusFilter) : undefined,
  )).orderBy(desc(crewLessons.id)).limit(LESSON_LIMIT);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <PageHeader title="Sổ kinh nghiệm" backHref="/studio" />
      <p className="text-base text-muted">Bài học AI rút ra từ các video đã làm, theo vai và trạng thái.</p>
      <form className="glass grid gap-3 rounded-2xl p-4 sm:grid-cols-[1fr_1fr_auto]">
        <select name="role" aria-label="Vai" defaultValue={roleFilter ?? ""} className={SELECT_CLASS}>
          <option value="">Tất cả vai</option>
          {ROSTER.map((role) => <option key={role.id} value={role.id}>{role.title}</option>)}
        </select>
        <select name="status" aria-label="Trạng thái" defaultValue={statusFilter ?? ""} className={SELECT_CLASS}>
          <option value="">Tất cả trạng thái</option>
          <option value="trial">Đang thử</option>
          <option value="active">Đang dùng</option>
          <option value="retired">Đã bỏ</option>
        </select>
        <button className={`btn-secondary ${BUTTON_CLASS}`}>Lọc</button>
      </form>
      {lessons.length === 0 && <EmptyNote title="Chưa có bài học phù hợp" hint="Bỏ bớt bộ lọc, hoặc chờ AI rút thêm kinh nghiệm sau các video mới." />}
      <ul className="space-y-3">
        {lessons.map((lesson) => {
          const status = LESSON_STATUS[lesson.status];
          return (
            <li key={lesson.id} className="glass space-y-2 rounded-2xl p-4 text-base">
              <p className="font-semibold leading-snug">{lesson.rule}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={status.tone}>{status.label}</Chip>
                <span className="text-sm text-muted">{roleById(lesson.role).title} · {lesson.channel}</span>
              </div>
              {lesson.reason && <p className="line-clamp-3 text-muted" title={lesson.reason}>{lesson.reason}</p>}
              {lesson.trialVideoIds.length > 0 && (
                <div className="flex flex-wrap gap-x-4">
                  {lesson.trialVideoIds.map((id) => <Link key={id} className="inline-flex min-h-11 items-center text-gold hover:underline" href={`/videos/${id}`}>Video #{id}</Link>)}
                </div>
              )}
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center text-muted">Bằng chứng và số liệu trước / sau</summary>
                <pre className="whitespace-pre-wrap break-all rounded-xl bg-black/30 p-3 text-sm">{JSON.stringify({ evidence: lesson.evidence, before: lesson.metricBefore, after: lesson.metricAfter }, null, 2)}</pre>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
