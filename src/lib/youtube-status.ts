/** Phần `status` của video YouTube (videos.insert/update) mà Studio ghi. */
export type YoutubeStatusBody = {
  privacyStatus: "private" | "public" | "unlisted";
  publishAt?: string;
  selfDeclaredMadeForKids: boolean;
  containsSyntheticMedia: boolean;
  embeddable?: boolean;
  publicStatsViewable?: boolean;
  license?: string;
};

/** Trạng thái video đọc từ videos.list (part=status); API KHÔNG trả `containsSyntheticMedia` nên không biết video đã khai báo chưa. */
export type YoutubeListedStatus = Partial<Omit<YoutubeStatusBody, "containsSyntheticMedia">>;

/**
 * Giọng đọc AI + ảnh AI thật-như-thật → mọi lần ghi `status` đều phải gửi `containsSyntheticMedia: true`
 * (nhãn "nội dung tổng hợp"). `selfDeclaredMadeForKids` luôn false.
 */
export function aiDisclosedStatus(status: Pick<YoutubeStatusBody, "privacyStatus"> & Partial<YoutubeStatusBody>): YoutubeStatusBody {
  return { ...status, selfDeclaredMadeForKids: false, containsSyntheticMedia: true };
}

/**
 * Body `status` cho videos.update (part=status) bật nhãn tổng hợp mà GIỮ các trường khác: update ghi đè cả `status` nên trường
 * thiếu có thể bị đặt lại (embeddable/publicStatsViewable → false, publishAt mất). `publishAt` chỉ giữ khi video còn riêng tư.
 */
export function preserveStatusWithAiLabel(listed: YoutubeListedStatus): YoutubeStatusBody {
  const privacyStatus = listed.privacyStatus ?? "private";
  return aiDisclosedStatus({
    privacyStatus,
    ...(privacyStatus === "private" && listed.publishAt ? { publishAt: listed.publishAt } : {}),
    ...(listed.embeddable === undefined ? {} : { embeddable: listed.embeddable }),
    ...(listed.publicStatsViewable === undefined ? {} : { publicStatsViewable: listed.publicStatsViewable }),
    ...(listed.license ? { license: listed.license } : {}),
  });
}
