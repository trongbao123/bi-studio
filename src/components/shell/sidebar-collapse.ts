/** Khoá lưu lựa chọn thu gọn menu trái; đổi khoá khi redesign để bỏ trạng thái lưu từ bản cũ. */
export const SIDEBAR_COLLAPSED_KEY = "studio.sidebar.collapsed.v2";

/** Giá trị lưu khi menu thu gọn. */
export const SIDEBAR_COLLAPSED_VALUE = "1";

/** Giá trị lưu khi menu mở rộng. */
export const SIDEBAR_EXPANDED_VALUE = "0";

/**
 * Trạng thái thu gọn đã lưu: chỉ tin lựa chọn lưu sau redesign, mặc định mở rộng.
 * @param storage - kho lưu của trình duyệt
 * @returns true khi người dùng đã chủ động thu gọn
 */
export function readSidebarCollapsed(storage: Pick<Storage, "getItem">): boolean {
  try {
    const stored = storage.getItem(SIDEBAR_COLLAPSED_KEY);

    return stored === SIDEBAR_COLLAPSED_VALUE;
  } catch (error) {
    console.warn("menu: không đọc được trạng thái thu gọn", error);

    return false;
  }
}

/**
 * Đọc lựa chọn thu gọn từ localStorage của trình duyệt; kho bị chặn thì mặc định mở rộng.
 * @returns true khi người dùng đã chủ động thu gọn
 */
export function readStoredSidebarCollapsed(): boolean {
  try {
    return readSidebarCollapsed(window.localStorage);
  } catch (error) {
    console.warn("menu: không mở được kho lưu", error);

    return false;
  }
}

/**
 * Lưu lựa chọn thu gọn; kho bị chặn thì giữ phiên hiện tại dùng được.
 * @param isCollapsed - menu đang thu gọn
 */
export function storeSidebarCollapsed(isCollapsed: boolean): void {
  const value = isCollapsed ? SIDEBAR_COLLAPSED_VALUE : SIDEBAR_EXPANDED_VALUE;
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, value);
  } catch (error) {
    console.warn("menu: không lưu được trạng thái thu gọn", error);
  }
}
