import { BOOK_CHUNK_ATTRIBUTE, BOOK_PAGE_TURN_EASING, BOOK_TURN_MS } from "@/lib/story/constants/chapter-page.constant";
import { BookPageTurn } from "@/lib/story/enums/BookPageTurn.enum";
import type { BookLayout } from "@/lib/story/chapter-book";

/** Thẻ HTML của các phần tử dựng tay khi lật trang. */
const DIV = "div";

/** Lớp CSS của dòng cột chữ. */
const COLS_CLASS = "ch-cols";

/** Lớp CSS của tờ giấy đang lật. */
const LEAF_CLASS = "ch-leaf";

/** Giữ trạng thái cuối của hoạt ảnh sau khi chạy xong. */
const FILL_FORWARDS = "forwards";

/** Góc lật của tờ giấy qua gáy sách, độ. */
const FLIP_ANGLE = 180;

/** Góc tờ giấy đã lật gần hết khi sách chỉ có một trang. */
const SINGLE_FLIP_NEAR = 100;

/** Góc tờ giấy mờ hẳn khi sách chỉ có một trang. */
const SINGLE_FLIP_END = 120;

/** Độ đậm bóng nếp gấp ở giữa lượt lật. */
const SHADE_PEAK = 0.5;

/** Độ đậm bóng đổ lên trang bên dưới lúc bắt đầu lật. */
const CAST_START = 0.55;

/** Độ đậm bóng của tờ giấy một trang. */
const SINGLE_SHADE = 0.6;

/** Đầu vào dựng một mặt trang. */
export interface FaceRequest {
  /** Chỉ số trang cần dựng trong đoạn nguồn. */
  page: number;
  /** Số trang in ở chân trang (toàn sách), rỗng khi không in. */
  numberText: string;
  /** Vị trí ngang của mặt trang trong lớp phủ, pixel. */
  left: number;
  /** Bề rộng mặt trang, pixel. */
  width: number;
  /** Bố cục sách. */
  layout: BookLayout;
  /** Dòng cột chữ của đoạn chứa trang, để sao chép đúng trang; null khi trang trống. */
  cols: HTMLElement | null;
  /** Chữ đầu trang. */
  head: string;
}

/** Đầu vào dựng tờ giấy lật. */
export interface LeafRequest {
  /** Lớp phủ chứa các mặt trang. */
  overlay: HTMLElement;
  /** Chiều lật. */
  direction: BookPageTurn;
  /** Trang đầu hiện tại. */
  index: number;
  /** Trang đầu sau khi lật. */
  target: number;
  /** Bề rộng một nửa quyển sách. */
  half: number;
  /** Số trang hiện cùng lúc. */
  perView: number;
  /** Dựng mặt trang: trang, bên trái hay phải, vị trí ngang. */
  face: (page: number, left: boolean, offset: number) => HTMLElement;
}

/**
 * Tạo một phần tử div.
 * @param className - Lớp CSS.
 * @param style - Kiểu nội tuyến, rỗng nếu không có.
 * @returns Phần tử div.
 */
export function makeDiv(className: string, style = ""): HTMLElement {
  const element = document.createElement(DIV);
  element.className = className;
  element.style.cssText = style;

  return element;
}

/**
 * Tạo một lớp bóng đổ.
 * @param className - Lớp CSS của bóng.
 * @param style - Kiểu nội tuyến thêm, rỗng nếu không có.
 * @returns Phần tử bóng.
 */
function shadeElement(className: string, style = ""): HTMLElement {
  return makeDiv(`ch-shade ${className}`, style);
}

/**
 * Tạo một mặt trang tĩnh (đầu trang, số trang, chữ của đúng trang đó) cho tờ giấy đang lật.
 * @param request - Trang cần dựng, vị trí, bố cục, dòng cột chữ gốc và chữ đầu trang.
 * @returns Phần tử mặt trang.
 */
export function buildFace(request: FaceRequest): HTMLElement {
  const { layout, page } = request;
  const face = makeDiv("ch-pg face", `left:${request.left}px;width:${request.width}px;--padx:${layout.padX}px`);
  if (request.cols === null) {
    return face;
  }

  const head = makeDiv("rh");
  head.textContent = request.head;
  const number = makeDiv("pn");
  number.textContent = request.numberText;
  const box = makeDiv("fbox", `left:${layout.padX}px;top:${layout.padTop}px;width:${layout.pageWidth}px;height:${layout.viewHeight}px`);
  const copy = request.cols.cloneNode(true) as HTMLElement;
  copy.className = COLS_CLASS;
  copy.removeAttribute(BOOK_CHUNK_ATTRIBUTE);
  copy.removeAttribute("aria-hidden");
  copy.style.left = "0";
  copy.style.clipPath = "";
  copy.style.transform = `translateX(${-page * layout.stride}px)`;
  box.appendChild(copy);
  face.append(head, number, box);

  return face;
}

/**
 * Tờ giấy một trang: lật quanh mép trái rồi mờ đi.
 * @param request - Yêu cầu lật.
 * @returns Lời hứa hoàn tất khi hoạt ảnh kết thúc.
 */
function singlePageLeaf(request: LeafRequest): Promise<Animation> {
  const { overlay, direction, index, target, half, face } = request;
  const forward = direction === BookPageTurn.Next;
  const leaf = makeDiv(LEAF_CLASS, `left:0;width:${half}px;transform-origin:left center`);
  const frontPage = forward ? index : target;
  const underPage = forward ? target : index;
  const front = face(frontPage, true, 0);
  const under = face(underPage, true, 0);
  const shade = shadeElement("f");
  front.append(shade);
  leaf.append(front);
  overlay.append(under, leaf);
  const nearEnd = `rotateY(-${SINGLE_FLIP_NEAR}deg)`;
  const farEnd = `rotateY(-${SINGLE_FLIP_END}deg)`;
  const toward = [{ transform: "rotateY(0deg)", opacity: 1 }, { transform: nearEnd, opacity: 1, offset: 0.7 }, { transform: farEnd, opacity: 0 }];
  const back = [{ transform: farEnd, opacity: 0 }, { transform: nearEnd, opacity: 1, offset: 0.3 }, { transform: "rotateY(0deg)", opacity: 1 }];
  const shadeKeys = forward ? [{ opacity: 0 }, { opacity: SINGLE_SHADE }] : [{ opacity: SINGLE_SHADE }, { opacity: 0 }];
  const leafKeys = forward ? toward : back;
  const leafTiming: KeyframeAnimationOptions = { duration: BOOK_TURN_MS, easing: BOOK_PAGE_TURN_EASING, fill: FILL_FORWARDS };

  shade.animate(shadeKeys, { duration: BOOK_TURN_MS, fill: FILL_FORWARDS });
  const animation = leaf.animate(leafKeys, leafTiming);

  return animation.finished;
}

/**
 * Tờ giấy hai trang quay quanh gáy sách (rotateY), kèm bóng nếp gấp và bóng đổ.
 * @param request - Yêu cầu lật.
 * @returns Lời hứa hoàn tất khi hoạt ảnh kết thúc.
 */
function spreadLeaf(request: LeafRequest): Promise<Animation> {
  const { overlay, direction, index, target, half, face } = request;
  const forward = direction === BookPageTurn.Next;
  const shadeTiming: KeyframeAnimationOptions = { duration: BOOK_TURN_MS, fill: FILL_FORWARDS };
  const frontClass = forward ? "f" : "b";
  const backClass = forward ? "b" : "f";
  const frontShade = shadeElement(frontClass);
  const backShade = shadeElement(backClass);
  const castStyle = forward ? `left:${half}px;width:${half}px;right:auto` : `left:0;width:${half}px;right:auto`;
  const castClass = forward ? "c" : "cl";
  const cast = shadeElement(castClass, castStyle);
  const frontFace = forward ? face(index + 1, false, 0) : face(index, true, 0);
  const backFace = forward ? face(target, true, 0) : face(target + 1, false, 0);

  backFace.classList.add("back");
  frontFace.append(frontShade);
  backFace.append(backShade);
  const leftPage = forward ? index : target;
  const rightPage = forward ? target + 1 : index + 1;
  const leftStatic = face(leftPage, true, 0);
  const rightStatic = face(rightPage, false, half);
  const origin = forward ? "left" : "right";
  const leafLeft = forward ? half : 0;
  const leaf = makeDiv(LEAF_CLASS, `left:${leafLeft}px;width:${half}px;transform-origin:${origin} center`);
  leaf.append(frontFace, backFace);
  overlay.append(leftStatic, rightStatic, cast, leaf);
  frontShade.animate([{ opacity: 0 }, { opacity: SHADE_PEAK, offset: 0.5 }, { opacity: SHADE_PEAK }], shadeTiming);
  backShade.animate([{ opacity: SHADE_PEAK }, { opacity: SHADE_PEAK, offset: 0.5 }, { opacity: 0 }], shadeTiming);
  cast.animate([{ opacity: CAST_START }, { opacity: 0 }], { duration: BOOK_TURN_MS, easing: "ease-in", fill: FILL_FORWARDS });
  const angle = forward ? -FLIP_ANGLE : FLIP_ANGLE;
  const leafTiming: KeyframeAnimationOptions = { duration: BOOK_TURN_MS, easing: BOOK_PAGE_TURN_EASING, fill: FILL_FORWARDS };
  const animation = leaf.animate([{ transform: "rotateY(0deg)" }, { transform: `rotateY(${angle}deg)` }], leafTiming);

  return animation.finished;
}

/** Đầu vào chốt một lượt lật. */
export interface SettleRequest {
  /** Lớp phủ lật cần gỡ. */
  overlay: HTMLElement;
  /** Đưa trang đích lên khung thật, phải xong đồng bộ (React flushSync). */
  commit: () => void;
}

/**
 * Chốt lượt lật: đưa trang đích lên khung thật trước, rồi mới gỡ lớp phủ, để không có khung hình nào lộ trang cũ.
 * @param request - Lớp phủ và cách đưa trang đích lên khung thật.
 */
export function settleTurn(request: SettleRequest): void {
  try {
    request.commit();
  } finally {
    request.overlay.remove();
  }
}

/**
 * Dựng và chạy tờ giấy lật: hai trang quay quanh gáy, một trang lật rồi mờ đi.
 * @param request - Lớp phủ, chiều lật, trang hiện tại và đích, bề rộng và cách dựng mặt trang.
 * @returns Lời hứa hoàn tất khi hoạt ảnh kết thúc.
 */
export function playLeafTurn(request: LeafRequest): Promise<Animation> {
  if (request.perView === 1) {
    return singlePageLeaf(request);
  }

  return spreadLeaf(request);
}
