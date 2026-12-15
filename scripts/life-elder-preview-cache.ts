import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { RoutedTextRequest } from "@/lib/ai/types";

/** Inputs that identify one actual local model response. */
interface PreviewAnswer<T> {
  /** Private directory for this preview session. */
  directory: string;
  /** Provider and model requested on this route. */
  route: string;
  /** Exact text, instructions and sampling settings for this call. */
  request: RoutedTextRequest;
  /** Validation contract for a fresh or retained response. */
  schema: z.ZodType<T>;
  /** Calls the selected provider if this exact input has no saved response. */
  generate: () => Promise<T>;
}

/** Resume expensive local rehearsals without attaching responses to changed source or instructions. */
export async function readOrGeneratePreviewAnswer<T>(answer: PreviewAnswer<T>): Promise<T> {
  const schema = z.toJSONSchema(answer.schema);
  const structured = "schema" in answer.request;
  const identity = JSON.stringify({ ...answer.request, schema, structured, route: answer.route });
  const key = createHash("sha256").update(identity).digest("hex");
  const filename = path.join(answer.directory, key);
  try {
    const saved = await readFile(filename, "utf8");
    const previous = answer.schema.parse(JSON.parse(saved));

    return previous;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  const generated = await answer.generate();
  const temporary = `${filename}.${randomUUID()}.tmp`;

  await mkdir(answer.directory, { recursive: true, mode: 0o700 });
  try {
    await writeFile(temporary, JSON.stringify(generated), { mode: 0o600 });
    await rename(temporary, filename);
  } finally {
    await rm(temporary, { force: true });
  }

  return generated;
}
