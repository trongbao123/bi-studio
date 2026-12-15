/** Router gọi trước mỗi lượt AI. Preview chỉ dùng thông tin đăng nhập cục bộ và bỏ phiên cần ghi lại refresh token. */
function clearPreviewCodexSession(): void {
  delete process.env.CODEX_TEXT_AUTH_JSON;
}

/** Báo lỗi nếu một provider mới yêu cầu lưu thông tin đăng nhập trong lúc dựng thử. */
function rejectPreviewSecretWrite(): never {
  throw new Error("Bản nghe thử không thể lưu thông tin đăng nhập của provider.");
}

export { clearPreviewCodexSession as loadSecrets, rejectPreviewSecretWrite as saveSecret };
