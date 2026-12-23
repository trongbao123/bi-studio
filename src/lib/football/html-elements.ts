const VOID_ELEMENTS = new Set(["br", "img", "hr", "input", "meta", "link", "source", "wbr"]);
const MAX_OPEN_ELEMENTS = 200;

/** Tách HTML thành chữ và thẻ; phần tử ở vị trí lẻ là thẻ. */
export const HTML_TAG = /(<\/?[a-z!][^<>]*>)/i;

/** Tên thẻ viết thường của một thẻ mở hoặc đóng. */
export function tagName(tag: string): string {
  const name = /^<\/?([a-z\d]*)/i.exec(tag)?.[1] ?? "";

  return name.toLowerCase();
}

/**
 * Các phần tử đang mở, biết có đang nằm trong phần tử bị đánh dấu hay không.
 *
 * @remarks Có trần độ sâu để trang cố tình lồng thẻ không làm chạy bậc hai.
 */
export class ElementStack {
  private readonly open: { name: string; marked: boolean }[] = [];
  private markedDepth = 0;

  get depth(): number {
    return this.open.length;
  }

  get insideMarked(): boolean {
    return this.markedDepth > 0;
  }

  contains(name: string): boolean {
    return this.open.some((element) => element.name === name);
  }

  apply({ tag, marked }: { tag: string; marked: boolean }): void {
    const name = tagName(tag);
    if (tag.startsWith("</")) {
      this.close(name);

      return;
    }

    const childless = VOID_ELEMENTS.has(name) || tag.endsWith("/>");
    if (childless || this.open.length >= MAX_OPEN_ELEMENTS) {
      return;
    }

    this.markedDepth += marked ? 1 : 0;
    this.open.push({ name, marked });
  }

  private close(name: string): void {
    const index = this.open.findLastIndex((element) => element.name === name);
    if (index === -1) {
      return;
    }

    const closed = this.open.splice(index);
    this.markedDepth -= closed.filter((element) => element.marked).length;
  }
}
