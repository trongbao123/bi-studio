const DIGIT_WORDS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const GROUP_UNITS = ["", "nghìn", "triệu", "tỷ"];
const GROUP_SIZE = 1000;
const HUNDRED = 100;
const TEN = 10;
const FIVE = 5;
const MAX_SPOKEN = GROUP_SIZE ** GROUP_UNITS.length - 1;

function onesAfterTens(tens: number, ones: number): string {
  if (ones === 1 && tens > 1) {
    return "mốt";
  }

  const word = ones === FIVE ? "lăm" : DIGIT_WORDS[ones];

  return word;
}

function belowHundred(amount: number): string {
  const tens = Math.floor(amount / TEN);
  const ones = amount % TEN;
  if (tens === 0) {
    return DIGIT_WORDS[ones];
  }

  const head = tens === 1 ? "mười" : `${DIGIT_WORDS[tens]} mươi`;

  if (ones === 0) {
    return head;
  }

  const tail = onesAfterTens(tens, ones);
  const spoken = `${head} ${tail}`;

  return spoken;
}

/** Nhóm đứng sau nhóm khác luôn đọc đủ hàng trăm: 2001 là "hai nghìn không trăm lẻ một". */
function belowThousand(amount: number, isFirstGroup: boolean): string {
  const hundreds = Math.floor(amount / HUNDRED);
  const rest = amount % HUNDRED;
  if (hundreds === 0 && isFirstGroup) {
    return belowHundred(rest);
  }

  const head = `${DIGIT_WORDS[hundreds]} trăm`;
  if (rest === 0) {
    return head;
  }

  const tail = rest < TEN ? `lẻ ${DIGIT_WORDS[rest]}` : belowHundred(rest);
  const spoken = `${head} ${tail}`;

  return spoken;
}

function thousandGroups(amount: number): number[] {
  const groups: number[] = [];
  for (let left = amount; left > 0; left = Math.floor(left / GROUP_SIZE)) {
    groups.unshift(left % GROUP_SIZE);
  }

  return groups;
}

/** Nhóm toàn số 0 không được đọc. */
function spokenGroup(group: number, index: number, groupCount: number): string {
  if (group === 0) {
    return "";
  }

  const isFirstGroup = index === 0;
  const unit = GROUP_UNITS[groupCount - 1 - index];
  const amountWords = belowThousand(group, isFirstGroup);
  const spoken = `${amountWords} ${unit}`.trim();

  return spoken;
}

/**
 * Đọc số nguyên thành chữ tiếng Việt cho máy đọc giọng.
 * @param amount - số từ 0 tới dưới một nghìn tỷ
 * @returns chữ đọc, vd 1931 thành "một nghìn chín trăm ba mươi mốt"
 * @throws RangeError khi số âm, lẻ hoặc quá lớn
 */
export function spokenNumber(amount: number): string {
  const isUnreadable = !Number.isInteger(amount) || amount < 0 || amount > MAX_SPOKEN;
  if (isUnreadable) {
    throw new RangeError(`Không đọc được số ${amount}.`);
  }

  if (amount === 0) {
    return DIGIT_WORDS[0];
  }

  const groups = thousandGroups(amount);
  const spokenGroups = groups.map((group, index) => spokenGroup(group, index, groups.length));
  const words = spokenGroups.filter(Boolean);
  const spoken = words.join(" ");

  return spoken;
}
