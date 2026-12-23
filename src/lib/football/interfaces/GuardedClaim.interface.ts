/** Loại khẳng định mà câu trích phải nói ra, không chỉ nhắc đúng người. */
export interface GuardedClaim {
  /** Tên loại khẳng định, ghi vào lý do hỏi lại. */
  label: string;
  /** Cách câu kịch bản nói ra khẳng định. */
  said: RegExp;
  /** Cách câu trích, Việt hay Anh, chứng minh nó. */
  proof: RegExp;
  /** Câu trích chứng minh không cần nhắc đúng người; cảm xúc thì luôn cần. */
  anyone?: boolean;
}
