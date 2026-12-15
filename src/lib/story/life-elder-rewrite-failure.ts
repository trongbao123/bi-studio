import { ZodError } from "zod";

/** Only the controlled reason may be printed in public runner logs. */
export class ElderRewriteFailure extends Error {
  constructor(readonly publicReason: string, privateDetail?: string | null) {
    const diagnostic = privateDetail ? `${publicReason} ${privateDetail}` : publicReason;
    super(diagnostic);
  }
}

/** Extract the driver code without serializing its SQL, bindings or connection URL. */
function postgresErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error) || !("code" in error)) {
    return undefined;
  }

  const code = error.code;
  if (typeof code === "string" && /^[A-Z0-9]{5}$/u.test(code)) {
    return code;
  }

  return undefined;
}

/** PostgreSQL and schema validation errors can embed the entire query or private story in their message. */
export function describeElderRewriteError(error: unknown): ElderRewriteFailure {
  if (error instanceof ElderRewriteFailure) {
    return error;
  }
  if (!(error instanceof Error)) {
    return new ElderRewriteFailure("Lỗi không xác định khi viết lại.");
  }

  const code = postgresErrorCode(error.cause) ?? postgresErrorCode(error);
  if (code) {
    return new ElderRewriteFailure(`Lỗi cơ sở dữ liệu (SQLSTATE ${code}).`);
  }

  if (error instanceof ZodError) {
    const issues = error.issues.map(issue => `${issue.path.join(".")} (${issue.code})`);
    const detail = issues.join(", ");

    return new ElderRewriteFailure("Dữ liệu không khớp schema.", detail);
  }

  return new ElderRewriteFailure("Lỗi nội bộ khi viết lại.", error.name);
}
