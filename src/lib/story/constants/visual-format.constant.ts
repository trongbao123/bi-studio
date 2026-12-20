import { LIFE_TTS_VOICE } from "./life-voice.constant";

/** Hồ sơ kênh sở hữu định dạng radio truyện đời. */
export const LIFE_STORY_CHANNEL = "chuyen-doi";

/** Người dẫn chuyện của kênh là một vai cố định: giọng ô male của bộ, không đổi theo giới nhân vật chính. */
export const LIFE_NARRATOR_VOICE = LIFE_TTS_VOICE;

/** Vai người dẫn chuyện cố định trong kịch bản phân vai: nam trung niên. */
export const LIFE_NARRATOR = { gender: "male", age: 50 } as const;

/** Giới hạn byte UTF-8 trước khi nối thêm ghi công stock vào mô tả YouTube. */
export const DESCRIPTION_BYTE_LIMIT = 5000;

/** Hệ số tempo của giọng người dẫn chuyện đời: 1 = tốc độ gốc, narrate bỏ bước atempo và tên file cache không có hậu tố -x (chủ kênh chốt "1x"). */
export const LIFE_NARRATION_TEMPO = 1;

/** Mô tả chân dung người dẫn chuyện cho ảnh khung radio; không mang giới/tuổi/ngoại hình nhân vật chính. */
export const LIFE_NARRATOR_PORTRAIT = `a middle-aged man around ${LIFE_NARRATOR.age} years old`;
