"use client";

import { useRouter } from "next/navigation";
import { SelectVariant } from "@/components/ui/enums/SelectVariant.enum";
import { Select, type SelectOption } from "@/components/ui/select";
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
  /** URL cho từng giá trị Vai (đã giữ các bộ lọc khác). */
  roleHrefs: Record<string, string>;
  /** URL cho từng giá trị Nguồn. */
  sourceHrefs: Record<string, string>;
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
 * @param props - tuỳ chọn, giá trị đang chọn và URL từng giá trị
 * @returns hai ô chọn
 */
export function TraceFilters({ roleOptions, sourceOptions, role, source, roleHrefs, sourceHrefs }: TraceFiltersProps) {
  const router = useRouter();
  const go = (hrefs: Record<string, string>) => (value: string) => {
    const target = hrefs[value];
    if (target) router.push(target);
  };

  return (
    <div className="ag-filterform">
      <Select aria-label="Lọc theo vai" prefix="Vai" options={toSelectOptions(roleOptions)} value={role} onChange={go(roleHrefs)} variant={SelectVariant.Ghost} />
      <Select aria-label="Lọc theo nguồn" prefix="Nguồn" options={toSelectOptions(sourceOptions)} value={source} onChange={go(sourceHrefs)} variant={SelectVariant.Ghost} />
    </div>
  );
}
