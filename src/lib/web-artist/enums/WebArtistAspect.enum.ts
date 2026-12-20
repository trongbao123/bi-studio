/** Tỉ lệ khung của một ảnh cần vẽ; extension chỉ lặp lại giá trị này, không tự suy từ kích thước. */
export enum WebArtistAspect {
  /** Ngang. */
  Landscape = "16:9",
  /** Dọc. */
  Portrait = "9:16",
  /** Vuông. */
  Square = "1:1",
}
