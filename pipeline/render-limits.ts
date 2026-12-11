/** Trần mỗi kênh luôn dương; cấu hình thiếu hoặc không hợp lệ giữ hành vi tuần tự. */
export function channelRenderLimit(raw = process.env.RENDER_PER_CHANNEL): number {
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}
