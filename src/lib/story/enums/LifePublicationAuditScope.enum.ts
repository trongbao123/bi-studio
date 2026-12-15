/** Phân biệt audit chỉ chữ ảnh với audit toàn bộ bản sao công khai. */
export enum LifePublicationAuditScope {
  /** Chứng nhận ba câu chữ in trên ảnh. */
  Captions = "captions",
  /** Tiêu đề, mô tả và cả ba câu chữ đã được kiểm cùng nhau. */
  Publication = "publication",
}
