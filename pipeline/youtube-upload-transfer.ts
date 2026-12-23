import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { YOUTUBE_UPLOAD_STATUS_TIMEOUT_MS } from "@/lib/constants/youtube-upload.constant";
import { YoutubeUploadUncertain } from "./youtube-upload-uncertain";

/** Phiên upload resumable đã mở, sẵn sàng nhận tệp. */
export interface UploadTransfer {
  /** URL phiên; ai có nó là gửi được vào phiên, nên không log và không lưu. */
  location: string;
  /** Access token của kênh. */
  token: string;
  /** Tệp video. */
  file: string;
  /** Số byte của tệp. */
  size: number;
}

interface FailedTransfer {
  transfer: UploadTransfer;
  failure: unknown;
}

interface UploadAnswer {
  id?: string;
  error?: { message?: string };
}

const COMPLETED_STATUSES: readonly number[] = [200, 201];

const INCOMPLETE_STATUS = 308;

const HIDDEN_SESSION = "<phiên upload>";

async function readUploadAnswer(youtubeReply: Response): Promise<UploadAnswer> {
  try {
    return (await youtubeReply.json()) as UploadAnswer;
  } catch {
    console.warn(`⚠ YouTube trả thân không đọc được (${youtubeReply.status}).`);

    return {};
  }
}

async function putFile({ location, token, file, size }: UploadTransfer): Promise<string> {
  const transferred = await fetch(location, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "video/mp4", "Content-Length": String(size) },
    body: Readable.toWeb(createReadStream(file)) as ReadableStream,
    duplex: "half",
  } as RequestInit);
  const answer = await readUploadAnswer(transferred);
  if (!transferred.ok || !answer.id) {
    throw new Error(`Upload YouTube lỗi: ${transferred.status} ${answer.error?.message ?? ""}`);
  }

  return answer.id;
}

async function querySession({ location, token, size }: UploadTransfer): Promise<Response | null> {
  const headers = { Authorization: `Bearer ${token}`, "Content-Length": "0", "Content-Range": `bytes */${size}` };
  const signal = AbortSignal.timeout(YOUTUBE_UPLOAD_STATUS_TIMEOUT_MS);
  try {
    return await fetch(location, { method: "PUT", headers, redirect: "manual", signal });
  } catch {
    console.warn("⚠ Không hỏi được phiên upload.");

    return null;
  }
}

async function recoverUpload({ transfer, failure }: FailedTransfer): Promise<string> {
  const rawReason = failure instanceof Error ? failure.message : String(failure);
  const reason = rawReason.replaceAll(transfer.location, HIDDEN_SESSION);
  const sessionState = await querySession(transfer);
  if (sessionState && COMPLETED_STATUSES.includes(sessionState.status)) {
    const { id } = await readUploadAnswer(sessionState);
    if (id) {
      return id;
    }
  }

  if (sessionState?.status === INCOMPLETE_STATUS) {
    throw new Error(`${reason} — YouTube chưa nhận đủ tệp.`);
  }

  const asked = sessionState ? `phiên trả ${sessionState.status}` : "không hỏi được phiên";
  throw new YoutubeUploadUncertain(`${reason} — chưa xác nhận được YouTube đã nhận video hay chưa (${asked}).`);
}

/**
 * Gửi tệp vào phiên upload; gửi lỗi thì hỏi chính phiên đó YouTube đã nhận tới đâu.
 * @param transfer - phiên và tệp
 * @returns id video YouTube
 * @throws YoutubeUploadUncertain khi không biết video đã được tạo hay chưa
 * @throws Error khi phiên xác nhận chưa nhận đủ tệp
 */
export async function transferVideo(transfer: UploadTransfer): Promise<string> {
  try {
    return await putFile(transfer);
  } catch (error) {
    return recoverUpload({ transfer, failure: error });
  }
}
