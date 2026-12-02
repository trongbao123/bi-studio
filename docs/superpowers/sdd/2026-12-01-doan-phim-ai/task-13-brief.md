### Task 13: YouTube Analytics

**Files:** Modify: `src/lib/youtube.ts` (SCOPES thêm `https://www.googleapis.com/auth/yt-analytics.readonly`); Create: `src/lib/youtube-analytics.ts`, `src/lib/youtube-analytics.test.ts`.

**Interfaces:** `retentionCurve(channel, videoId): Promise<{ ratio: number; watch: number; relative: number }[] | null>` (Analytics API `reports`, dimensions `elapsedVideoTimeRatio`, metrics `audienceWatchRatio,relativeRetentionPerformance`, filter `video==ID`); `videoStats(channel, videoId, days): Promise<{ views; avgViewPercentage; avgViewDuration; impressionsCtr: number | null }>`; thiếu scope (403 `insufficientPermissions`) → trả `null` + cờ `needsReconnect` để UI hiện nút "Kết nối lại YouTube".

- [ ] **Step 1: Test** với fetch giả: parse 100 điểm đường cong; 403 thiếu scope → `null` và `needsReconnect(channel) === true`.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5:** Ghi HANDOFF "Cần chủ kênh: Kết nối lại YouTube cho Sử Ký Kể Chuyện + Chuyện Đời Lắng Đọng". **Commit** `feat(analytics): YouTube Analytics retention + CTR`.

