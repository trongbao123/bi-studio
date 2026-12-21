import { CHAPTER_CAST_TRAIT_LABELS } from "@/lib/story/constants/chapter-page.constant";
import { ChapterCastSource } from "@/lib/story/enums/ChapterCastSource.enum";
import type { CastMember, ChapterCast } from "@/lib/story/chapter-cast";

/** Dấu đánh dấu nội dung do AI điền từ hồ sơ truyện. */
const AI_MARK = "✦ AI";

/**
 * Thẻ một nhân vật: tên, vai và các đặc điểm gập mở đánh dấu AI.
 * @param props - Nhân vật.
 * @returns Thẻ nhân vật.
 */
function Person({ member }: { member: CastMember }) {
  const initial = member.name.trim().split(/\s+/).at(-1)?.[0] ?? "?";

  return (
    <div className="ch-person">
      <span className="ch-avatar" aria-hidden="true">{initial}</span>
      <div style={{ minWidth: 0 }}>
        <span className="t1">{member.name}</span>
        {member.role && <div className="t3">{member.role}</div>}
        {member.traits.map((item) => (
          <details key={item.trait} className="ch-fld">
            <summary className="t3">{CHAPTER_CAST_TRAIT_LABELS[item.trait]} {item.fromAi && <span className="ch-ai" title="AI điền từ hồ sơ Architect">{AI_MARK}</span>}</summary>
            <p className="t2" style={{ margin: "2px 0 0 18px" }}>{item.value}</p>
          </details>
        ))}
      </div>
    </div>
  );
}

/**
 * Tab Nhân vật: hồ sơ Architect nếu có, nếu không là tên tách từ dàn ý, nếu không là ghi chú trống.
 * @param props - Danh sách nhân vật kèm nguồn.
 * @returns Nội dung tab.
 */
export function ChapterCastPanel({ cast }: { cast: ChapterCast }) {
  if (cast.source === ChapterCastSource.None) {
    return <div className="ch-pad"><p className="t2" style={{ color: "var(--muted)" }}>Chưa có nhân vật: dàn ý chưa nêu tên và chương chưa có hồ sơ truyện.</p></div>;
  }

  const sourceNote = cast.source === ChapterCastSource.Outline ? "tách từ dàn ý" : "hồ sơ Architect";

  return (
    <div className="ch-pad">
      <div className="ch-sec-h"><h2 className="t1">Trong chương</h2><span className="t3">{cast.members.length} nhân vật · {sourceNote}</span></div>
      {cast.members.map((member) => <Person key={member.name} member={member} />)}
    </div>
  );
}
