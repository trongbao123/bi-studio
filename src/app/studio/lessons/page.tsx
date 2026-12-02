import Link from "next/link";
import { connection } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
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
    <div className="space-y-5">
      <PageHeader eyebrow="Đoàn phim" title="Sổ kinh nghiệm" />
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
      {lessons.length === 0 && <p className="text-sm text-muted">Chưa có bài học phù hợp.</p>}
      <ul className="space-y-2">
        {lessons.map((lesson) => (
          <li key={lesson.id} className="glass space-y-2 rounded-xl p-4">
            <p className="font-medium">{lesson.rule}</p>
            <p className="text-sm text-muted">{roleById(lesson.role).title} · {lesson.channel} · {lesson.status}</p>
            {lesson.reason && <p className="text-sm">{lesson.reason}</p>}
            {lesson.trialVideoIds.map((id) => <Link key={id} className="mr-2 text-sm text-gold" href={`/videos/${id}`}>Video #{id}</Link>)}
            <details className="text-sm">
              <summary>Bằng chứng và số liệu trước / sau</summary>
              <pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify({ evidence: lesson.evidence, before: lesson.metricBefore, after: lesson.metricAfter }, null, 2)}</pre>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
