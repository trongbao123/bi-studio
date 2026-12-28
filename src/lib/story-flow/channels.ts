import { DETECTIVE_CHANNEL_KEY } from "@/lib/detective/detective-story";
import { FOOTBALL_CHANNEL_KEY } from "@/lib/football/football-story";

/** Các kênh đang chạy; kênh khác coi như đã dừng và giấu mặc định. */
export const ACTIVE_CHANNELS: readonly string[] = ["chuyen-doi", "lich-su", FOOTBALL_CHANNEL_KEY, DETECTIVE_CHANNEL_KEY];
