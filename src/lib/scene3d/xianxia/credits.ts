/** Ghi công mô hình rồng theo CC-BY-4.0: nguồn duy nhất cho trang /about, lệnh xuất clip và tài liệu. */
export const DRAGON_MODEL_CREDIT = {
  title: "Lowpoly textured Chinese Dragon",
  author: "Khyoocumber",
  sourceUrl: "https://sketchfab.com/3d-models/lowpoly-textured-chinese-dragon-4021eb82c1964cb8bd7618a8b4117d8c",
  license: "CC-BY-4.0",
  licenseUrl: "http://creativecommons.org/licenses/by/4.0/",
  changes: "bent along a flight path at render time",
} as const;

/** Dòng ghi công một dòng, dán thẳng vào mô tả video hoặc trang web. */
export function dragonCreditLine(): string {
  const { title, author, sourceUrl, license, licenseUrl, changes } = DRAGON_MODEL_CREDIT;
  return `"${title}" by ${author} (${sourceUrl}) is licensed under ${license} (${licenseUrl}). Changes: ${changes}.`;
}
