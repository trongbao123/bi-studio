import type { ChannelTone } from "../enums/ChannelTone.enum";

/** Ký hiệu và màu của một kênh. */
export interface ChannelBrand {
  /** Hai chữ trên ô logo. */
  mark: string;
  /** Màu nhận diện. */
  tone: ChannelTone;
}
