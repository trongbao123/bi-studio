const MAX_ROUNDS = 3;
const MAX_LISTED_PROBLEMS = 30;

/** Một việc giao AI làm tới khi đúng luật. */
export interface AskPlan<Answer> {
  /** Tên việc, hiện trong lý do hỏng. */
  label: string;
  /** Hỏi AI; `feedback` rỗng ở lượt đầu, về sau là bản trước và các lỗi. */
  ask: (feedback: string) => Promise<Answer>;
  /** Chấm câu trả lời; rỗng là đạt. */
  check: (answer: Answer) => string[] | Promise<string[]>;
  /** Tự sửa bản cuối khi AI hết lượt mà còn lỗi; bản sửa vẫn phải qua `check`. */
  repair?: (answer: Answer) => Answer;
}

function feedbackOf(answer: unknown, problems: readonly string[], earlier: readonly string[]): string {
  const listed = problems.slice(0, MAX_LISTED_PROBLEMS).join("\n- ");
  const previous = JSON.stringify(answer);
  const current = `Bản trước:\n${previous}\n\nBản trước có lỗi. Sửa đúng các chỗ này và trả lại TOÀN BỘ:\n- ${listed}`;
  if (earlier.length === 0) {
    return current;
  }

  const older = earlier.slice(0, MAX_LISTED_PROBLEMS).join("\n- ");

  return `${current}\n\nLỗi đã gặp ở các bản trước nữa, đừng lặp lại:\n- ${older}`;
}

const isSameAnswer = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

/**
 * Hỏi AI, chấm, đưa lỗi lại cho AI sửa.
 * Log chỉ ghi số lỗi vì Actions của repo công khai; nội dung lỗi nằm trong Error để ghi lên web.
 * @param plan - tên việc, cách hỏi và cách chấm
 * @returns câu trả lời đã đạt
 * @throws Error kèm các lỗi còn lại khi hết lượt sửa
 */
export async function askUntilValid<Answer>({ label, ask, check, repair }: AskPlan<Answer>): Promise<Answer> {
  let feedback = "";
  let problems: string[] = [];
  const earlier: string[] = [];
  for (let round = 1; round <= MAX_ROUNDS; round += 1) {
    const answer = await ask(feedback);
    problems = await check(answer);
    console.log(`${label}: lượt ${round}, ${problems.length} lỗi`);
    if (problems.length === 0) {
      return answer;
    }

    feedback = feedbackOf(answer, problems, earlier);
    earlier.push(...problems);
    if (repair && round === MAX_ROUNDS) {
      const repaired = repair(answer);
      if (isSameAnswer(repaired, answer)) {
        break;
      }

      problems = await check(repaired);
      if (problems.length === 0) {
        return repaired;
      }
    }
  }

  throw new Error(`${label}: AI sửa ${MAX_ROUNDS} lượt vẫn còn lỗi: ${problems.join("; ")}`);
}
