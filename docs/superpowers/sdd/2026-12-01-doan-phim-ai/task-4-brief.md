### Task 4: EDL schema + kẹp theo kênh

**Files:** Create: `src/lib/crew/edl.ts`, `src/lib/crew/channel-style.ts`, `src/lib/crew/edl.test.ts`

**Interfaces:**
- Produces: `edlSchema` (zod, đúng JSON §7.1 spec, `version: 1`); `type Edl`, `type EdlShot`; `type ChannelStyle = { transitions: TransitionType[]; maxZoom: number; maxNonCutPerMinute: number; paceSeconds: Record<"slow"|"normal"|"fast", [number, number]>; grades: Grade[]; sfx: SfxType[]; coldOpenSeconds: [number, number] }`; `CHANNEL_STYLE: Record<"lich-su"|"chuyen-doi", ChannelStyle>` (lịch sử: transitions `cut, ink, smoke, dip_black`, maxZoom 1.12, coldOpen [30,45]; chuyện đời: `cut, crossfade, dip_black`, maxZoom 1.10); `defaultEdl(shots: DirectorShot[], channel): Edl` (tái tạo hằng số hiện tại: camera theo `shot.camera`, transition `cut`, nhạc theo `moodOfShot` hiện có, sfx hiện có, cold open theo `coldOpenShots`); `clampEdl(raw: unknown, shots: DirectorShot[], channel, seconds: number): { edl: Edl; fixes: string[] }`.

- [ ] **Step 1: Test** `edl.test.ts`:
  - `clampEdl` với `transitionIn.type:"flash"` ở lịch sử → `"cut"`, `fixes` có 1 dòng.
  - `zoomTo: 1.5` → `1.12`; `zoomFrom: NaN` → `1.0`.
  - `shotId` lạ bị bỏ; shot thiếu được điền từ `defaultEdl`; shot trùng giữ cái đầu; thứ tự EDL = thứ tự đạo diễn.
  - Quá `maxNonCutPerMinute` → các chuyển cảnh thừa (sau cùng) thành `cut`.
  - `music[].to > seconds` → cắt về `seconds`; đoạn nhạc chồng nhau → cắt đoạn sau.
  - `sfx.at < 0` hoặc `> seconds` bị bỏ; `gain` kẹp [0, 1.5].
  - `coldOpen.shotIds` lạ bị bỏ; `seconds` kẹp [30,45] (lịch sử).
  - `raw` không phải object → trả `defaultEdl`, `fixes[0]` chứa "EDL hỏng".
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `feat(crew): EDL schema + kẹp theo phong cách kênh`.

