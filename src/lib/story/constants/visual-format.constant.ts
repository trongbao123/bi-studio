import { LIFE_TTS_VOICE, LIFE_TTS_VOICE_FEMALE } from "./life-voice.constant";

/** Hồ sơ kênh sở hữu định dạng radio truyện đời. */
export const LIFE_STORY_CHANNEL = "chuyen-doi";

/** Giọng dùng để tra preset TTS khớp người kể trong hồ sơ phân vai. */
export const RADIO_NARRATOR_VOICE = { male: LIFE_TTS_VOICE, female: LIFE_TTS_VOICE_FEMALE } as const;

/** Giới hạn byte UTF-8 trước khi nối thêm ghi công stock vào mô tả YouTube. */
export const DESCRIPTION_BYTE_LIMIT = 5000;

/** Hệ số tempo của giọng kể dành cho người nghe lớn tuổi (đích ~205-215 âm tiết/phút, ngang kênh đối thủ). */
export const ELDER_NARRATION_TEMPO = 1.1;

/** Người kể chuyện đời luôn là một ông trung niên hiền, trầm; đưa vào prompt chân dung radio thay cho giới/tuổi nhân vật. */
export const LIFE_NARRATOR_PORTRAIT = "a kind middle-aged man around 50 years old with a calm, deep, warm presence";
