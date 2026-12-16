import type { SceneFraming, SceneMotion } from "./enums/SceneCamera.enum";
import type { RadioScene } from "../../../pipeline/enums/RadioScene.enum";
import type { EdlShot } from "../crew/edl";

/** Câu theo đồng hồ của toàn video, giữ chỉ số nguồn qua mọi lần chỉnh chữ. */
export interface RadioEditorCue {
  /** Vị trí gốc, đếm từ 0 trong toàn video. */
  index: number;
  /** Đoạn chứa thời điểm bắt đầu câu. */
  segmentIndex: number;
  /** Giây bắt đầu trên bản dài. */
  start: number;
  /** Giây kết thúc trên bản dài. */
  end: number;
  /** Chữ phụ đề sau chỉnh sửa. */
  text: string;
  /** Lời dùng cho bộ đọc giọng. */
  speechText: string;
}

/** Mốc bắt đầu và kết thúc lấy từ tiến độ của lượt dựng. */
export interface RadioEditorSegment {
  /** Sắc thái được ghi trong EDL của bản xuất. */
  sceneLabel?: string;
  /** Shot của cảnh này trong EDL cùng asset, để dựng lại giữ chuyển động máy quay và hoà cảnh. */
  originalShot?: EdlShot;
  /** Cỡ cảnh và chuyển động được chọn trong nháp. */
  camera?: { framing: SceneFraming; motion: SceneMotion };
  /** Vị trí gốc, đếm từ 0 trong toàn video. */
  index: number;
  /** Giây bắt đầu trên bản dài. */
  start: number;
  /** Giây kết thúc trên bản dài. */
  end: number;
  /** Bối cảnh dùng để lọc nền thay thế. */
  scene: RadioScene;
  /** ID Pixabay khi biết chính xác nền đã chọn. */
  clipId: number | null;
  /** Ảnh tĩnh để nhận diện nền trước khi phát. */
  posterUrl: string | null;
  /** Câu đầu tiên bắt đầu trong đoạn. */
  firstLine: string;
  /** Tên PNG người kể thuộc Release của video. */
  portraitFile: string | null;
  /** Lời hiện tại khác bản thu gần nhất. */
  needsTts: boolean;
}

/** Các trường công khai dùng khi chọn nền. */
export interface RadioEditorClip {
  /** ID Pixabay của clip. */
  id: number;
  /** Bối cảnh dùng để lọc nền thay thế. */
  scene: RadioScene;
  /** Độ dài của file nền trước khi lặp. */
  seconds: number;
  /** Video nền để xem trước lựa chọn. */
  previewUrl: string;
  /** Ảnh tĩnh để nhận diện nền trước khi phát. */
  posterUrl: string;
}

/** Ảnh chân dung đã có trong Release của video. */
export interface RadioEditorPortrait {
  /** Tên file khi lưu vào lịch sử. */
  file: string;
  /** Đường dẫn ảnh kèm phiên bản Release. */
  url: string;
}

/** Mốc đoạn và tài nguyên thực tế do runner ghi cùng ID bản xuất. */
export interface RadioTimelineSegment {
  /** Giây bắt đầu trên bản xuất. */
  start: number;
  /** Giây cuối trên bản xuất. */
  end: number;
  /** Bối cảnh của nền thực tế. */
  scene: RadioScene;
  /** Null khi đoạn dùng ảnh dự phòng. */
  clipId: number | null;
  /** Tên file ảnh người kể thực tế. */
  portraitFile: string | null;
}

/** Bằng chứng timeline thuộc cùng file media mà Studio đang phát. */
export interface RadioTimeline {
  /** Giọng đã chọn theo hồ sơ phân vai của truyện này. */
  narratorVoice?: string;
  /** ID asset của video dài. */
  assetId: number;
  /** ID giọng và hình đã được lưu cùng lượt tạo video dài. */
  media?: Record<string, number>;
  /** Bắt đầu từ 0 và liên tiếp trên đồng hồ của bản xuất. */
  segments: RadioTimelineSegment[];
}

/** Dữ liệu đã chiếu từ timeline gốc và các chỉnh sửa đang có hiệu lực. */
export interface RadioEditorModel {
  /** Bản dựng bằng ảnh cảnh của Chuyện đời. */
  lifeScenes?: boolean;
  /** Tiếng động ghi trong EDL cùng asset. */
  effects?: { at: number; duration: number; type: string }[];
  /** Cho phép ghi khi đã xác nhận nguồn của timeline. */
  editable: boolean;
  /** Giải thích tình trạng dữ liệu cho video cũ hay video đang dựng. */
  readOnlyReason: string | null;
  /** Nháp còn thay đổi thực tế so với bản đã xuất gần nhất. */
  hasExportChanges?: boolean;
  /** ID của file đã được QC, chỉ hiển thị khi khớp bản dài hiện tại. */
  reviewedAssetId?: number;
  /** Khóa video trong Studio. */
  videoId: number;
  /** Tiêu đề bản dựng hoặc tên chương chưa dựng. */
  title: string;
  /** Tổng thời gian trên đồng hồ của trình biên tập, đơn vị giây. */
  duration: number;
  /** Bản dài đã dựng gần nhất. */
  videoUrl: string | null;
  /** Bản thu toàn video trước khi trộn nhạc. */
  audioUrl: string | null;
  /** Những bản nhạc được ghi công trong lượt dựng. */
  music: string[];
  /** Các đoạn nền theo thứ tự phát. */
  segments: RadioEditorSegment[];
  /** Các câu phụ đề có mốc của đúng asset. */
  cues: RadioEditorCue[];
  /** Các clip còn sẵn sàng cho lựa chọn mới. */
  clips: RadioEditorClip[];
  /** Những chân dung thực có trên Release. */
  portraits: RadioEditorPortrait[];
  /** Bản gốc làm mốc phát lại lịch sử. */
  sourceAssetId: number | null;
  /** Bản dài hiện đang phát trong Studio. */
  currentAssetId: number | null;
}
