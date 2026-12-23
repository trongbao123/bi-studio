import { COURT_WORDS, DONE_WORDS, SPECULATION_WORDS, TRANSFER_TITLE_WORDS, UNSETTLED_WORDS } from "./constants/editorial.constant";
import { SENSITIVE_WORDS } from "./constants/news-matching.constant";
import { SensitivityLevel } from "./enums/SensitivityLevel.enum";
import { TransferState } from "./enums/TransferState.enum";
import { wordPattern } from "./feed-text";

/** Câu trích và tít dùng để kiểm một nhãn của AI. */
export interface PickLabels {
  transfer: TransferState;
  transferQuote: string;
  transferProven: boolean;
  sensitivity: SensitivityLevel;
  sensitivityProven: boolean;
  titles: string[];
  quotes: string[];
}

const DONE = wordPattern(DONE_WORDS);
const UNSETTLED = wordPattern(UNSETTLED_WORDS);
const TRANSFER_TALK = wordPattern(TRANSFER_TITLE_WORDS);
const SPECULATION = wordPattern(SPECULATION_WORDS);
const SENSITIVE = wordPattern(SENSITIVE_WORDS);
const COURT = wordPattern(COURT_WORDS);

function transferContradicted({ transfer, transferQuote, titles }: PickLabels): string | null {
  const unfinished = !DONE.test(transferQuote) || UNSETTLED.test(transferQuote);
  if (transfer === TransferState.DONE && unfinished) {
    return "câu trích không nói việc đã hoàn tất";
  }

  const aboutTransfer = [...titles, transferQuote].some((text) => TRANSFER_TALK.test(text));

  return transfer === TransferState.NONE && aboutTransfer ? "tít hoặc câu trích là chuyện chuyển nhượng" : null;
}

function verifiedTransfer(labels: PickLabels): { transfer: TransferState; note: string[] } {
  const { transfer, transferProven } = labels;
  const fault = transferProven ? transferContradicted(labels) : "không có câu trích khớp";
  if (!fault) {
    return { transfer, note: [] };
  }

  return { transfer: TransferState.UNCLEAR, note: [`phân loại "${transfer}" bị hạ thành chưa rõ: ${fault}`] };
}

function verifiedSensitivity({ sensitivity, sensitivityProven, titles }: PickLabels): { sensitivity: SensitivityLevel; note: string[] } {
  if (sensitivity !== SensitivityLevel.NORMAL) {
    return { sensitivity, note: [] };
  }

  const worded = titles.some((title) => SENSITIVE.test(title));
  if (sensitivityProven && !worded) {
    return { sensitivity, note: [] };
  }

  return { sensitivity: SensitivityLevel.SENSITIVE, note: ["mức nhạy cảm bị nâng: trích không khớp hoặc tít có từ nhạy cảm"] };
}

/** Nhãn sau khi code đối chiếu: chỉ hạ độ chắc chắn và nâng độ nhạy cảm, không bao giờ ngược lại. */
export function classifyPick(labels: PickLabels) {
  const { transfer, note: transferNote } = verifiedTransfer(labels);
  const { sensitivity, note: sensitivityNote } = verifiedSensitivity(labels);
  const { titles, quotes } = labels;
  const unconfirmed = [...titles, ...quotes].some((text) => SPECULATION.test(text));
  const court = titles.some((title) => COURT.test(title));
  const notes = [...transferNote, ...sensitivityNote];
  const downgraded = transfer !== labels.transfer;

  return { transfer, sensitivity, unconfirmed, downgraded, court, notes };
}
