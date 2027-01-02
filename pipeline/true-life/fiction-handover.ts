import { LIFE_CHANNEL_KEY } from "./constants/true-life.constant";
import { isWriterSwitchedOn } from "./switch";

/** Kênh đã giao cho máy chuyện có thật thì daily không viết truyện bịa nữa. */
export async function isFictionHandedOver(channel: string | null): Promise<boolean> {
  if (channel !== LIFE_CHANNEL_KEY) {
    return false;
  }

  return isWriterSwitchedOn();
}
