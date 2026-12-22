"use client";

import { useRouter } from "next/navigation";
import { SelectVariant } from "@/components/ui/enums/SelectVariant.enum";
import { Select, type SelectOption } from "@/components/ui/select";
import { VALUE_PLACEHOLDER } from "@/lib/ai/trace-links";
import type { FilterOption } from "@/lib/ai/trace-view";

/** Đầu vào của hai ô chọn Vai và Nguồn. */
type TraceFiltersProps = {
  /** Tuỳ chọn ô Vai. */
  roleOptions: FilterOption[];
  /** Tuỳ chọn ô Nguồn. */
  sourceOptions: FilterOption[];
  /** Giá trị Vai đang chọn. */
  role: string;
  /** Giá trị Nguồn đang chọn. */
  source: string;
  /** Đường dẫn khi đổi Vai (đã giữ các bộ lọc khác), `{value}` thay bằng giá trị mới. */
  roleHrefTemplate: string;
  /** Đường dẫn khi đổi Nguồn, `{value}` thay bằng giá trị mới. */
  sourceHrefTemplate: string;
};

/**
 * Chuyển tuỳ chọn lọc thành tuỳ chọn của ô chọn: nhãn, số lượt bên phải.
 * @param options - tuỳ chọn lọc
 * @returns tuỳ chọn ô chọn
 */
function toSelectOptions(options: FilterOption[]): SelectOption[] {
  return options.map((option) => ({ value: option.value, label: option.label, meta: option.calls }));
}

/**
 * Hai ô chọn Vai và Nguồn của Theo dõi AI (ô chọn tự vẽ, có tìm khi nhiều mục); đổi giá trị thì chuyển trang.
 * @param props - tuỳ chọn, giá trị đang chọn và mẫu đường dẫn
 * @returns hai ô chọn
 */
export function TraceFilters({ roleOptions, sourceOptions, role, source, roleHrefTemplate, sourceHrefTemplate }: TraceFiltersProps) {
  const router = useRouter();
  const go = (template: string) => (value: string) => {
    const target = template.replace(VALUE_PLACEHOLDER, encodeURIComponent(value));
    router.push(target);
  };

  return (
    <div className="ag-filterform">
      <Select aria-label="Lọc theo vai" prefix="Vai" options={toSelectOptions(roleOptions)} value={role} onChange={go(roleHrefTemplate)} variant={SelectVariant.Ghost} />
      <Select aria-label="Lọc theo nguồn" prefix="Nguồn" options={toSelectOptions(sourceOptions)} value={source} onChange={go(sourceHrefTemplate)} variant={SelectVariant.Ghost} />
    </div>
  );
}
