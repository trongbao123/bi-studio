/** Một lượt đọc có người nói + cảm xúc; `pauseAfter` là khoảng lặng sau lượt khi đổi người nói (TURN_GAP, voice-cast.ts). */
export type SpeechTurn = { speaker: string; voice: string; style: string; text: string; pauseAfter?: number };
