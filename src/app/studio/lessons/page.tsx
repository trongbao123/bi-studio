import Link from "next/link";
import { connection } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { crewLessons } from "@/db/schema";
import { isCrewRoleId, roleById, ROSTER } from "@/lib/crew/roster";

const LESSON_LIMIT = 100;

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
    <div className="max-w-6xl space-y-4">
      <header><h1 className="text-xl font-semibold">Sổ kinh nghiệm</h1><p className="text-sm text-muted">Bài học AI rút ra, theo vai và trạng thái.</p></header>
      <form className="flex flex-wrap gap-2">
        <select name="role" aria-label="Vai" defaultValue={roleFilter ?? ""}>
          <option value="">Tất cả vai</option>
          {ROSTER.map((role) => <option key={role.id} value={role.id}>{role.title}</option>)}
        </select>
        <select name="status" aria-label="Trạng thái" defaultValue={statusFilter ?? ""}>
          <option value="">Tất cả trạng thái</option>
          <option value="trial">Đang thử</option>
          <option value="active">Đang dùng</option>
          <option value="retired">Đã bỏ</option>
        </select>
        <button className="btn-secondary">Lọc</button>
      </form>
      {lessons.length === 0 && <p className="rounded-xl border border-white/10 bg-black/25 p-4 text-sm text-muted">Chưa có bài học phù hợp.</p>}
      <ul hidden={lessons.length === 0} className="divide-y divide-white/10 rounded-xl border border-white/10 bg-black/25">
        {lessons.map((lesson) => (
          <li key={lesson.id} className="space-y-1 px-4 py-2.5 text-sm">
            <p className="font-medium">{lesson.rule}</p>
            <p className="text-xs text-muted">{roleById(lesson.role).title} · {lesson.channel} · {lesson.status}</p>
            {lesson.reason && <p className="line-clamp-2 text-sm" title={lesson.reason}>{lesson.reason}</p>}
            {lesson.trialVideoIds.map((id) => <Link key={id} className="mr-2 text-xs text-gold hover:underline" href={`/videos/${id}`}>Video #{id}</Link>)}
            <details className="text-xs">
              <summary className="cursor-pointer text-muted">Bằng chứng và số liệu trước / sau</summary>
              <pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify({ evidence: lesson.evidence, before: lesson.metricBefore, after: lesson.metricAfter }, null, 2)}</pre>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
