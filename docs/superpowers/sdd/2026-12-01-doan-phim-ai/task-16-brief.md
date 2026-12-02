### Task 16: Producer — thống kê đoàn + bản tin ngày

**Files:** Create: `src/lib/crew/stats.ts` (+test), `pipeline/crew/daily-brief.ts`. Modify: bước daily.

**Interfaces:** `crewStats(jobs: CrewJob[], days = 7): { byRole: Record<CrewRoleId, { jobs; avgMinutes; returnRate; avgScore: number | null }>; bottleneck: CrewRoleId | null; aiQcSkipRate: number; leadTimeHours: number | null }` (bottleneck = vai có tổng phút lớn nhất; hoà → returnRate cao hơn); `dailyBrief()` → Claude viết ≤ 12 dòng từ `crewStats` + video ra hôm qua + quy tắc đổi trạng thái → `notify` Telegram + lưu `app_settings["daily_brief"]`; `aiQcSkipRate > 0.3` → dòng cảnh báo đầu bản tin.

- [ ] **Step 1: Test** `crewStats` với dữ liệu mẫu: bottleneck đúng, returnRate = returned/(done+returned), skip rate.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Commit** `feat(crew): thống kê đoàn + bản tin ngày`.

