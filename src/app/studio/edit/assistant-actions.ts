"use server";

import { revalidatePath } from "next/cache";
import { assistantRequestSchema, mutateAssistantProposal } from "@/lib/crew/ai-editing-store";
import { isStudioAuthorized } from "@/lib/studio-auth";

/** Revalidate the editor only after a proposal decision has been saved. */
export async function decideAssistantProposal(decisionRequest: unknown) {
  if (!(await isStudioAuthorized())) return { error: "Cần đăng nhập để chỉnh bản dựng." };
  const request = assistantRequestSchema.safeParse(decisionRequest);
  if (!request.success) return { error: "Yêu cầu xử lý đề xuất không hợp lệ." };

  try {
    const savedDecision = await mutateAssistantProposal(request.data);
    if ("ops" in savedDecision) revalidatePath(`/studio/edit/${request.data.videoId}`);
    return savedDecision;
  } catch (error) {
    console.error("Không lưu được quyết định chỉnh sửa AI:", error);
    return { error: "Không lưu được quyết định chỉnh sửa AI." };
  }
}
