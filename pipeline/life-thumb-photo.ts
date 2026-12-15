import type { Script } from "./voice-cast";
import type { ThumbId } from "./thumb-plan";

/** Vai trò ảnh khác nhau của từng biến thể, kể cả khi pack cũ dùng chung kiểu ảnh. */
const PHOTO_SUBJECT: Record<ThumbId, string> = {
  a: "protagonist at confrontation",
  b: "protagonist with decisive object",
  c: "reaction of receiving character",
};
/** Ràng buộc kỹ thuật cho ảnh nguồn và vùng trống cần để renderer ghép chữ. */
const PHOTO_FRAME = {
  medium: "photograph", shot: "tight facial close-up", crop: "hairline to collar",
  subjectSide: "left half", faceHeight: "nearly full frame height", lighting: "bright diffuse daylight",
  rightHalf: "plain defocused background", saturation: "vivid natural color",
  visibleWriting: false, visibleDigits: false, watermark: false, signage: false, graphicOverlays: false,
};
/** Chỉ nhận mệnh đề về chỉ đạo máy hoặc bố trí chữ, không khớp chuỗi con của vật chứng. */
const EXCLUDED_DIRECTION = /(?<![\p{L}\p{N}])(?:wide[ -]shot|full[ -]body shot|medium[ -]shot|camera angle|cinematic lighting|low[ -]key lighting|moody lighting|dimly lit|black (?:background|panel|space)|at night|in heavy shadow|gloomy dark room|dark (?:background|lighting|panel)|(?:top |bottom |video )?title(?!(?:\s+(?:deeds?|documents?|certificates?|of the (?:house|land|property)))\b)|headline|caption|typography|font|lettering|(?:plain |visible |yellow |on-screen )?text|overlay|watermark|logo|thumbnail layout|khung rộng|toàn cảnh|trung cảnh|nền đen|ánh sáng tối|điện ảnh|chữ (?:to|lớn|ba dòng|hai dòng|phủ|hiện|màu|viền)|tiêu đề|phông chữ|đường viền)(?![\p{L}\p{N}])/iu;
/** Tính chất ảnh có thể học từ style private và quy tắc đối thủ. */
const VISUAL_TRAITS = [
  { evidence: /đối diện|đối đầu|face.to.face|confront/iu, value: "face-to-face encounter" },
  { evidence: /đồ vật|vật chứng|prop|object/iu, value: "object in foreground" },
  { evidence: /phản ứng|reaction/iu, value: "reaction portrait" },
  { evidence: /tương phản|contrast/iu, value: "high contrast" },
  { evidence: /buổi sớm|buổi sáng|morning/iu, value: "morning light" },
  { evidence: /nắng|ánh sáng|daylight|bright/iu, value: "even facial lighting" },
  { evidence: /bão h[òó]a|rực rỡ|saturat|vivid/iu, value: "saturated scenery" },
  { evidence: /khóc|nước mắt|tear/iu, value: "tearful if grieving" },
  { evidence: /sốc|sững sờ|shocked|stunned/iu, value: "shocked if surprised" },
  { evidence: /người già|lớn tuổi|cao tuổi|elderly|older/iu, value: "older actor if in cast" },
];
/** Khoảng cách câu và các vế mô tả riêng biệt của SEO. */
const BRIEF_BREAK = /[.;,|\n]+/u;
/** Lời thoại rời không được trở thành lời yêu cầu in lên ảnh. */
const QUOTATION = /["“][^"”]+["”]/gu;

/** Các nguồn của một ảnh; tiêu đề chỉ dùng để loại câu bị lẫn vào mô tả. */
interface PhotoSource {
  /** Người kể đã xác thực từ chính truyện đang dựng. */
  narrator?: Script["narrator"];
  /** Phương án ảnh. */
  id: ThumbId;
  /** Tiêu đề xuất bản phải tách khỏi lệnh vẽ nền. */
  title: string;
  /** Ngoại hình và nhân vật thật. */
  cast: string;
  /** Hành động, đồ vật và địa điểm AI đã mô tả cho riêng phương án. */
  scene: string;
  /** Quan sát của bản học. */
  rules: string;
  /** Chỉ dẫn ảnh của biến thể từ pack đang hoạt động. */
  style?: string;
}

/** Lấy các mệnh đề thuần hình ảnh, bỏ câu có lời thoại, tiêu đề hoặc chỉ dẫn trình bày. */
function photoClauses(source: string, title: string): string[] {
  const fragments = source.replaceAll(QUOTATION, "").split(BRIEF_BREAK).map(clause => clause.split(EXCLUDED_DIRECTION)[0].trim());
  const normalizedTitle = title.toLocaleLowerCase("vi").trim();
  const allowed = (clause: string) => {
    const normalized = clause.toLocaleLowerCase("vi");
    const isTitleExcerpt = normalizedTitle.includes(normalized) || normalized.includes(normalizedTitle);

    return Boolean(clause) && !isTitleExcerpt;
  };

  return fragments.filter(allowed);
}

/** Dựng chỉ dẫn cho model vẽ ảnh nền; chỉ renderer được nhận chữ phủ. */
export function lifeThumbnailPhotoBrief({ id, title, cast, scene, rules, style = "", narrator }: PhotoSource): string {
  const castFacts = photoClauses(cast, title);
  const actionFacts = photoClauses(scene, title);
  const styleFacts = photoClauses(style, title);
  const visualEvidence = [...styleFacts, ...photoClauses(rules, title)].join(" ");
  const traits = VISUAL_TRAITS.filter(trait => trait.evidence.test(visualEvidence));
  const observations = traits.map(trait => trait.value);
  const subject = narrator ? { role: "narrator", age: narrator.age, gender: narrator.gender } : PHOTO_SUBJECT[id];
  const image = { cast: castFacts, scene: actionFacts, observations, subject, ...PHOTO_FRAME };

  return JSON.stringify(image);
}
