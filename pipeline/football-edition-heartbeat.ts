import { EDITION_BEAT_GRACE_MS, EDITION_CLOSED_STATUSES, EDITION_HEARTBEAT_MS, EDITION_LEASE_MS } from "@/lib/football/constants/edition.constant";
import { FootballEditionStatus } from "@/lib/football/enums/FootballEditionStatus.enum";
import { heartbeatFootballEdition, lostClaimError, readHeldStatus, type FootballClaim } from "./football-edition-store";

const SELF_CLOSED: readonly string[] = [
  ...EDITION_CLOSED_STATUSES.filter((status) => status !== FootballEditionStatus.EXPIRED),
  FootballEditionStatus.FAILED,
];

async function isStillOwned(claim: FootballClaim): Promise<boolean> {
  const beating = await heartbeatFootballEdition(claim);
  if (beating) {
    return true;
  }

  const status = await readHeldStatus(claim);

  return status !== null && SELF_CLOSED.includes(status);
}

function watchFootballLease(claim: FootballClaim) {
  const controller = new AbortController();
  let provenAtMs = Date.now();
  const lose = () => {
    const lost = lostClaimError(claim);
    controller.abort(lost);
  };
  const abortIfStale = () => {
    const silentMs = Date.now() - provenAtMs;
    if (silentMs >= EDITION_LEASE_MS) {
      lose();
    }
  };
  const beat = async () => {
    const sentAtMs = Date.now();
    const leftMs = provenAtMs + EDITION_LEASE_MS - sentAtMs;
    const graceMs = Math.max(leftMs, EDITION_BEAT_GRACE_MS);
    const hungGuard = setTimeout(abortIfStale, graceMs);
    try {
      const owned = await isStillOwned(claim);
      if (owned) {
        provenAtMs = sentAtMs;
      } else {
        lose();
      }
    } catch (error) {
      console.warn(`⚠ Không gửi được nhịp tim cho khung ${claim.key}`, error);
      abortIfStale();
    } finally {
      clearTimeout(hungGuard);
    }
  };
  const aborted = new Promise<void>((resolve) => controller.signal.addEventListener("abort", () => resolve(), { once: true }));
  const verify = async () => {
    await Promise.race([beat(), aborted]);
    controller.signal.throwIfAborted();
  };

  return { signal: controller.signal, beat, verify };
}

/**
 * Chạy việc viết và dựng trong khi giữ lease bằng nhịp tim. `signal` bị abort khi nhịp bị từ chối hoặc quá lease chưa
 * có nhịp thành công; khi đó kết quả bị bỏ và hàm ném lỗi mất chỗ. Việc không được chặn event loop.
 * @param job - quyền ghi và việc cần chạy
 * @returns kết quả của việc
 * @throws Error khi đã mất chỗ
 */
export async function withFootballHeartbeat<T>({ claim, work }: { claim: FootballClaim; work: (signal: AbortSignal) => Promise<T> }): Promise<T> {
  const lease = watchFootballLease(claim);
  await lease.verify();
  const timer = setInterval(() => void lease.beat(), EDITION_HEARTBEAT_MS);
  try {
    return await work(lease.signal).finally(lease.verify);
  } finally {
    clearInterval(timer);
  }
}
