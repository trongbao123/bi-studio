import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Bảng xuất của một module: hằng ở bản cũ, hàm ở bản mới. */
type ModuleExports = Record<string, unknown>;

/** Biểu thức kết thúc ở dấu chấm phẩy cuối dòng đầu tiên sau mốc. */
const EXPRESSION_END = /^([\s\S]*?);\n/;

/** Tham số có kiểu `(ten: string)` của hàm mũi tên ở mã nguồn cũ. */
const TYPED_PARAMETER = /\((\w+): string\)/;

/** Đọc giá trị của module: gọi hàm `functionName` nếu có (bản mới), không thì trả hằng `constName` (bản cũ). */
export function legacyValue<T>(moduleExports: ModuleExports, constName: string, functionName: string): T {
  const candidate = moduleExports[functionName] ?? moduleExports[constName];
  if (typeof candidate !== "function") {
    return candidate as T;
  }

  return candidate() as T;
}

/** Tham số của `legacySourceValue`. */
export type LegacySourceInput = {
  /** Module đã nạp (bản mới có hàm `functionName`). */
  moduleExports: ModuleExports;
  /** Tên hàm ở bản mới. */
  functionName: string;
  /** Đường dẫn file nguồn từ gốc repo (đọc ở bản cũ). */
  file: string;
  /** Mốc đứng ngay trước biểu thức ở bản cũ, vd `const X =`. */
  marker: string;
  /** Đối số truyền cho hàm (bản mới) hoặc cho biểu thức hàm (bản cũ). */
  args?: unknown[];
};

/** Giá trị của hằng không được xuất ở bản cũ: đọc từ mã nguồn bản cũ, hoặc gọi hàm ở bản mới. */
export function legacySourceValue<T>(input: LegacySourceInput): T {
  const args = input.args ?? [];
  const candidate = input.moduleExports[input.functionName];
  if (typeof candidate === "function") {
    const built = candidate(...args) as T;

    return built;
  }
  const source = readFileSync(join(process.cwd(), input.file), "utf8");
  const afterMarker = source.slice(source.indexOf(input.marker) + input.marker.length);
  const expression = EXPRESSION_END.exec(afterMarker)![1];
  const evaluated = new Function(`return (${expression.replace(TYPED_PARAMETER, "($1)")})`)();
  if (typeof evaluated !== "function") {
    return evaluated as T;
  }

  const result = evaluated(...args) as T;

  return result;
}
