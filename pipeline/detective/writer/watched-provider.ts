import type { RoutedJsonRequest, RoutedTextProvider, RoutedTextRequest } from "@/lib/ai/types";

/** Bọc nhà cung cấp chữ để biết lượt hỏng là do nội dung hay do hạ tầng. */
export class WatchedProvider implements RoutedTextProvider {
  /** Lời gọi gần nhất đã có câu trả lời. */
  hasAnswered = false;

  constructor(private readonly provider: RoutedTextProvider) {}

  /** Tên nhà cung cấp được bọc. */
  get name() {
    return this.provider.name;
  }

  /** Chuyển nguyên lời gọi lấy chữ. */
  generateText(request: RoutedTextRequest): Promise<string> {
    return this.provider.generateText(request);
  }

  /** Lấy JSON và ghi nhận đã có câu trả lời. */
  async generateJson<T>(request: RoutedJsonRequest<T>): Promise<T> {
    this.hasAnswered = false;
    const answer = await this.provider.generateJson(request);

    this.hasAnswered = true;

    return answer;
  }
}
