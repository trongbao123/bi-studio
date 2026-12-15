/** Stable identifiers for elder story evidence failures. */
export enum LifeElderIssue {
  /** Hồ sơ người kể cao tuổi không hợp lệ. */
  InvalidProfile = "invalid_profile",
  /** Thân truyện có lời kêu gọi tương tác kênh. */
  ChannelCta = "channel_cta",
  /** Tuổi người kể trong thân không khớp hồ sơ 60–75 tuổi. */
  NarratorAge = "narrator_age",
  /** Giới tính người kể trong thân chưa xác nhận đúng hồ sơ. */
  NarratorGender = "narrator_gender",
  /** Thân truyện thiếu quan hệ con cái/con dâu/con rể cụ thể. */
  Family = "family",
  /** Thân truyện thiếu tài sản hoặc khoản tiền cụ thể. */
  Asset = "asset",
}
