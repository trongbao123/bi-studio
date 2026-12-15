import { LIFE_STORY_CHANNEL, RADIO_NARRATOR_VOICE } from "./constants/visual-format.constant";
import type { Series } from "@/db/schema";
import { VisualFormat } from "./enums/VisualFormat.enum";
import { isLifeStory } from "./life";
import type { Script } from "@/../pipeline/voice-cast";

/** Định dạng được lưu trên bản ghi video. */
export { VisualFormat };

/** Chỉ chọn mặc định lúc tạo video. Hàng cũ thiếu định dạng giữ cách dựng cảnh. */
export function newVideoFormat(series: Pick<Series, "channel" | "genre">): VisualFormat {
  const belongsToLifeChannel = series.channel === LIFE_STORY_CHANNEL && isLifeStory(series);
  if (belongsToLifeChannel) {
    return VisualFormat.RADIO;
  }

  return VisualFormat.SCENES;
}

/** Bản ghi đang dựng và kênh sở hữu chương. */
type StoredVideoFormat = {
  /** Null đánh dấu video được tạo trước migration. */
  visualFormat: VisualFormat | null;
  /** Kênh và thể loại được lấy từ bộ của chính video. */
  series: Pick<Series, "channel" | "genre">;
};

/** Hàng cũ có định dạng null vẫn thuộc pipeline ảnh theo cảnh, kể cả khi kênh mở radio. */
export function usesRadioFormat({ visualFormat, series }: StoredVideoFormat): boolean {
  const radioEnabled = visualFormat === VisualFormat.RADIO && newVideoFormat(series) === VisualFormat.RADIO;

  return radioEnabled;
}

/** Giọng và chân dung radio dùng chung giới tính từ kịch bản đã phân vai. */
export function radioNarratorVoice(narrator: Script["narrator"]): string {
  return RADIO_NARRATOR_VOICE[narrator.gender];
}
