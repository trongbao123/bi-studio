import { z } from "zod";
import { textProvider } from "@/lib/ai";
import type { ManualSource } from "@/lib/crew/edl-draft";
import { changedEdlShots } from "@/lib/crew/edl-edit";
import { lessonsFor } from "@/lib/crew/lessons";
import { crewRoutes, loadCrewOverrides } from "@/lib/crew/overrides";
import type { QcIssue } from "@/lib/crew/qc-types";
import { patchEdl } from "./crew/film-editor";

const MAX_OWNER_SHOTS = 8;
const ownerShotSchema = z.object({ shotIds: z.array(z.string()).max(MAX_OWNER_SHOTS) });

type OwnerReturnEdlInput = { source: ManualSource; note: string };

/** The owner note did not produce an applicable edit. */
export class OwnerReturnUnresolvedError extends Error {}
/** The exact saved inputs could not be opened for this export. */
export class OwnerReturnSourceUnavailableError extends Error {}

/** Resolve the owner's note to exact saved shot IDs, then patch only those shots. */
export async function prepareOwnerReturnEdl({ source, note }: OwnerReturnEdlInput) {
  const { channel, shots, cues, edl, seconds } = source;
  const routes = crewRoutes("film-editor", await loadCrewOverrides());
  if (!routes.length) throw new OwnerReturnUnresolvedError("Chưa cấu hình model để áp dụng ghi chú trả về.");

  const provider = textProvider();
  const { shotIds } = await provider.generateJson({
    system: "Tìm các cảnh cần chỉnh theo ghi chú chủ kênh. Chỉ trả ID cảnh có căn cứ trong timeline, hoặc danh sách rỗng khi không xác định được. Không thay lời kể.",
    prompt: JSON.stringify({ note, shots, cues }),
    schema: ownerShotSchema,
    routes,
    role: "film-editor",
    tier: "quality",
  });
  const selectedIds = new Set(shotIds);
  const issues: QcIssue[] = shots.filter(({ id }) => selectedIds.has(id)).map(({ id, start, end }) => ({
    at: start, until: end, shotIds: [id], criterion: "pacing", severity: "major", note, suggestion: note,
  }));
  if (!issues.length) throw new OwnerReturnUnresolvedError("Chưa xác định được cảnh cần sửa từ ghi chú trả về.");

  const lessons = await lessonsFor({ role: "film-editor", channel });
  const patched = await patchEdl({ edl, issues, shots, cues, channel, seconds, lessons, provider });
  if (patched.failed) throw new OwnerReturnUnresolvedError("Film Editor chưa áp dụng được ghi chú trả về.");
  const patchedById = new Map(patched.edl.shots.map((shot) => [shot.shotId, shot]));
  const edited = { ...edl, shots: edl.shots.map((shot) => selectedIds.has(shot.shotId) ? patchedById.get(shot.shotId) ?? shot : shot) };
  const changedIds = changedEdlShots({
    before: { edl, imageReplacements: {} }, after: { edl: edited, imageReplacements: {} }, shots,
  });
  if (!changedIds.length) throw new OwnerReturnUnresolvedError("Ghi chú chưa tạo thay đổi cho cảnh nào trong bản dựng.");
  return { edl: edited, changedIds };
}
