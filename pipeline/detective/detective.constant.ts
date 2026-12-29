import type { StepState } from "@/lib/flow/model";

/** Bước của bộ dựng trinh thám. */
export const DETECTIVE_STAGE = { plan: "plan", voice: "voice", scenes: "scenes", video: "video" } as const;

/** Trạng thái bước ghi vào nhật ký trên web. */
export const STEP_STATE = { run: "run", done: "done", error: "error" } as const satisfies Record<string, StepState>;

/** Mã hoá file chữ của bộ dựng. */
export const TEXT_ENCODING = "utf8";

/** Tên file trung gian các bước trao cho nhau. */
export const DESK_FILE = { plan: "ke-hoach", cast: "vai", sceneParts: "phan-canh", marks: "moc.json", copy: "chu.json" } as const;
