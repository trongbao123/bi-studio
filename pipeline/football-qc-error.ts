/** Video không đạt kiểm tra thì không được coi là xong. */
export class FootballQcError extends Error {
  constructor(readonly problems: string[]) {
    super(`Video chưa đạt kiểm tra:\n- ${problems.join("\n- ")}`);
  }
}
