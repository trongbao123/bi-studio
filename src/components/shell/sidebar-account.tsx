import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/login/actions";
import { APP_LABEL, OWNER_LABEL, SIDE_ICON_SIZE, TOOLTIP_SEPARATOR } from "./constants/shell.constant";

/**
 * Dòng tài khoản ở chân menu trái: "Chủ kênh · Bi-Studio" và nút đăng xuất.
 * @returns dòng tài khoản
 */
export function SidebarAccountView() {
  return (
    <div className="ui-account" data-tip={`${OWNER_LABEL}${TOOLTIP_SEPARATOR}${APP_LABEL}`}>
      <span className="ui-avatar" aria-hidden="true">BI</span>
      <span className="ui-account-name"><b>{OWNER_LABEL}</b><small>{APP_LABEL}</small></span>
      <form action={logoutAction}>
        <button type="submit" aria-label="Đăng xuất"><LogOut size={SIDE_ICON_SIZE} aria-hidden="true" /><span className="ui-account-out">Đăng xuất</span></button>
      </form>
    </div>
  );
}
