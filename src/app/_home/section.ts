import { SectionStatus } from "./enums/SectionStatus.enum";

/** Dữ liệu một thẻ: sẵn sàng kèm dữ liệu hoặc lỗi. */
export type HomeSection<T> = { status: SectionStatus.Ready; data: T } | { status: SectionStatus.Failed };

/**
 * Đọc một thẻ; lỗi chỉ ghi log và trả trạng thái lỗi để thẻ khác không bị kéo theo.
 * @param label - tên thẻ, để ghi log
 * @param load - hàm đọc dữ liệu
 * @returns dữ liệu hoặc trạng thái lỗi
 */
export async function settleSection<T>(label: string, load: () => Promise<T>): Promise<HomeSection<T>> {
  try {
    const data = await load();

    return { status: SectionStatus.Ready, data };
  } catch (error) {
    console.error(`home: không đọc được ${label}`, error);

    return { status: SectionStatus.Failed };
  }
}
