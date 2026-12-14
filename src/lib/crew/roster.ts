/** Sổ nhân sự đoàn phim AI — thuần, dùng được cả ở server lẫn trang Cài đặt/Quy trình (không import DB). */

import type { AiJobId } from "@/lib/ai/jobs";
import { ROSTER_BACK } from "./roster-back";
import { ROSTER_FRONT } from "./roster-front";

/** 29 vai của đoàn phim AI, theo bảng đội hình §5.2 spec. */
export type CrewRoleId =
  | "producer"
  | "researcher"
  | "story-architect"
  | "writer"
  | "critic"
  | "outline-doctor"
  | "script-editor"
  | "fact-checker"
  | "director"
  | "character"
  | "archivist"
  | "image-artist"
  | "video-artist"
  | "voice"
  | "post-supervisor"
  | "film-editor"
  | "motion"
  | "colorist"
  | "sound"
  | "music"
  | "audio-engineer"
  | "subtitles"
  | "graphic"
  | "qc"
  | "retention"
  | "seo"
  | "channel-manager"
  | "analyst"
  | "gpu-engineer";

/** Phòng ban trong Studio (mục §10) mà vai thuộc về. */
export type Department = "management" | "development" | "production" | "post" | "growth" | "engineering";

/** Tên tiếng Việt của phòng ban — dùng ở lưới Nhân sự AI (`/studio/crew`) để nhóm thẻ theo phòng. */
export const DEPARTMENT_LABEL: Record<Department, string> = {
  management: "Quản lý",
  development: "Phát triển nội dung",
  production: "Sản xuất",
  post: "Hậu kỳ",
  growth: "Tăng trưởng",
  engineering: "Kỹ thuật",
};

/** Vai nào đọc bài học của vai nào trong Sổ kinh nghiệm (§9) — hiện chỉ hỗ trợ đọc bài học của chính vai mình. */
export type LessonScope = CrewRoleId;

/** Hồ sơ một nhân sự AI — hiển thị ở `/studio/crew/[role]`, chốt chuỗi AI + công cụ + chuẩn nghiệm thu. */
export type CrewRole = {
  id: CrewRoleId;
  title: string;
  department: Department;
  responsibilities: string[];
  skills: string[];
  /** Việc AI vai này phụ trách (id trong `AI_JOBS`); chuỗi AI nằm ở bảng việc + ghi đè `ai_job_routes`. Rỗng khi AI của vai là model vẽ ảnh/code (tả trong `tools`). */
  jobs: AiJobId[];
  tools: string[];
  memory: LessonScope[];
  permissions: string[];
  input: string;
  output: string;
  qualityGate: string;
  fallback: string;
  channels: ("lich-su" | "chuyen-doi")[];
  /** Vai bật/tắt được trên trang Quy trình; thiếu trường = luôn bật. */
  optional?: boolean;
};

/** Sổ nhân sự cố định — mỗi vai copy trách nhiệm/AI/công cụ/chuẩn nghiệm thu/dự phòng từ spec §5.2 + §7–9; dữ liệu tách ở `roster-front.ts`/`roster-back.ts` vì gộp một file quá dài. */
export const ROSTER: CrewRole[] = [...ROSTER_FRONT, ...ROSTER_BACK];

/** Mọi id vai hợp lệ, theo đúng thứ tự khai báo trong `ROSTER`. */
export const CREW_ROLE_IDS: CrewRoleId[] = ROSTER.map((role) => role.id);

const ROSTER_BY_ID = new Map(ROSTER.map((role) => [role.id, role]));
const CREW_ROLE_ID_SET = new Set<string>(CREW_ROLE_IDS);

/** Hồ sơ đầy đủ của một vai — ném lỗi nếu id không có trong sổ nhân sự (lỗi lập trình, không phải input người dùng). */
export function roleById(id: CrewRoleId): CrewRole {
  const role = ROSTER_BY_ID.get(id);
  if (!role) throw new Error(`Không có vai "${id}" trong sổ nhân sự.`);
  return role;
}

/** `value` có là id vai hợp lệ trong sổ nhân sự không — kiểm ở BIÊN nhận input ngoài (route params, server action) trước khi ép kiểu `CrewRoleId`, vì TypeScript không chặn được giá trị sai tới từ client lúc chạy thật. */
export function isCrewRoleId(value: string): value is CrewRoleId {
  return CREW_ROLE_ID_SET.has(value);
}
