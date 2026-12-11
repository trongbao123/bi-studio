# Design Brief — LIFE-STORY-ARCHITECT

- branch: feat-LIFE-STORY-ARCHITECT
- created_at: 2026-12-10T16:54:44Z
- brief_version: 3
- tiêu chí: docs/quality/engineering-judgment.md (8 trục design-first) · kiểm: design-brief.py check

## 1. Contract

Actor: job daily (GitHub Actions, ngoài Vercel), nút viết web (`src/app/actions.ts:writeChapterAction`, Vercel 300s), CLI `liferewrite`/`repolish`, chủ kênh (xem điểm, duyệt tay chương blocked).

ĐÃ XÁC NHẬN (chủ kênh 10/12/2026 chọn "làm đủ 3 phần"):
- Story Architect: 5 hướng cốt truyện cho cùng tiêu đề → tự chấm 4 trục → chọn tổng thể tốt nhất (không phải sốc nhất) → Story Bible (nhân vật: muốn/cần/sợ/điểm yếu/quá khứ/điều giấu/giới hạn đạo đức/lựa chọn khó; quan hệ; timeline; sự thật; ai biết gì; bí mật; manh mối + hồi lộ; ≥3 bước ngoặt cài cắm trước; dàn ý 5 hồi) + danh sách mô-típ cấm.
- Bible lưu `chapters.story_bible` (kèm `sourceKey`), gửi kèm mọi lượt viết. Prompt Writer giữ gọn (bài học 8/12: luật làm văn gồng).
- Script Doctor thang 100 (cốt truyện 20, nhân vật 15, logic nhân quả 15, giữ chân 15, cảm xúc 15, nguyên bản 10, hội thoại 5, kết 5), <80 sửa (giới hạn vòng), ≥80 qua; lưu điểm + lý do.

HIỆN CÓ giữ nguyên: `LIFE_WRITER_SYSTEM`, `LIFE_PACING`, `lifeContinueTask`, `lifeOutlinePrompt`, chấm mở đầu (`gradeOpening`/`polishOpening`), trạng thái cổng pending/blocked/null, `hasUnresolvedOpeningGate`; lịch sử + tiên hiệp không đổi.

GIẢ ĐỊNH: (G1) Architect lỗi không phải quota → viết kiểu cũ, Doctor vẫn chặn. (G2) Sửa tiêu đề/dàn ý không tự sinh lại bible (đặt null để sinh lại). (G3, đổi 11/12 theo chủ kênh) Studio → Phát triển nội dung hiển thị 5 hướng + Story Bible (job story-architect) và bảng điểm 8 trục (job critic). (G4) Hoà điểm hướng: logic → chiều sâu → số thứ tự nhỏ.
CÒN THIẾU: UI xem/sửa bible (ngoài phạm vi).

- AC-1: Given chuyện đời, storyBible null, ngoài Vercel. When writeChapterStep(id,"start"). Then đúng 2 lượt generateJson tuyến `story-architect` (5 hướng, rồi bible), lưu story_bible TRƯỚC lượt Writer, 1 crew_job vai story-architect có điểm 5 hướng + hướng chọn.
- AC-2: Given 5 hướng đã chấm. When `pickLifeDirection`. Then lấy tổng 4 trục cao nhất, loại hướng dính mô-típ cấm (trừ khi cả 5 dính), hoà theo G4; thuần, tất định.
- AC-3: Given bible <5 hồi | <3 bước ngoặt | setupAct ≥ revealAct | manh mối plantAct > revealAct | >8 nhân vật. When parse. Then zod refine lỗi → CLI hỏi lại → tuyến kế.
- AC-4: Given chương đã có storyBible. When start (kể cả liferewrite) / continue. Then không gọi Architect; prompt có khối "HỒ SƠ TRUYỆN", không còn dòng "tự lên (trong đầu, KHÔNG in ra)"; `system` giống hệt bản cũ.
- AC-5: Given không có bible. When start/continue/finish. Then viết như cũ; Doctor chấm bỏ phần đối chiếu hồ sơ; không ném lỗi.
- AC-6: Given Architect ném BẤT KỲ lỗi nào (kể cả QuotaExhaustedError — plan review M1: ném lên làm daily dừng cả 2 kênh dù Writer Gemini còn lượt). Then crew job fail, bible null, lượt viết đi tiếp kiểu cũ.
- AC-7: Given finish chuyện đời ngoài Vercel. When applyCriticGate. Then Doctor thay Critic; <80 (LIFE_DOCTOR_PASS_SCORE) → Script Editor sửa; tối đa LIFE_DOCTOR_ROUNDS=3 lượt chấm (2 bản sửa đều được chấm lại); điểm tổng do code cộng từ 8 trục đã kẹp và GHI ĐÈ `critique.score`; crew_jobs.output có breakdown/lý do/lệch hồ sơ/issues. Lỗi cấu trúc (bí mật lộ sớm, cảnh thừa, logic) ghi vào `reasons`, chỉ lỗi sửa được ở mức đoạn mới thành issue.
- AC-8: Given điểm cuối (lượt chấm cuối) ≥80 → gate null. 70–79 (LIFE_DOCTOR_BLOCK_SCORE=70) → gate null + `warning` "Script Doctor chấm N/100 — dưới 80, đã cho qua" (Telegram qua luồng warning hiện có). <70 hoặc Editor không đổi chữ khi <70 → blocked, lý do "Script Doctor chấm N/100 (dưới 70) sau k lượt chấm". Hết quota → pending. Lỗi khác → blocked kèm cảnh báo. (Plan review M4: số liệu thật Critic cũ 3/11 truyện <80, sửa theo đoạn chỉ +7 điểm → ngưỡng chặn cứng 80 sẽ làm kênh mất video.)
- AC-9: Given văn có câu sáo trong LIFE_CLICHE_PHRASES. Then lint thành issue đúng số đoạn, gửi Editor sửa kể cả khi ≥80.
- AC-10: Given lịch sử. Then Critic, ngưỡng 75, câu lý do giống từng chữ. Tiên hiệp bỏ qua như cũ.
- AC-11: Given chạy trên Vercel. Then không gọi Architect, cổng pending như hiện nay.
- AC-12: Given storyBible.sourceKey ≠ `lifeBibleSourceKey(title, outline)` (chủ kênh sửa tiêu đề/dàn ý, hoặc liferewrite khôi phục bản cũ). Then coi như không có bible: start sinh lại (ghi đè), continue/finish/Doctor bỏ hồ sơ. (Plan review M2.)
- AC-13: Given prompt Architect (cả 2 lượt). Then chứa KIỂU KẾT `lifeEnding(n)`, khung `LIFE_ACTS`, dòng "Người kể" từ outline, khối `lifeAvoidBlock` (đồ vật/câu mở đã dùng), `LIFE_FORBIDDEN_TROPES`; ràng buộc refine (5 hồi, ≥3 twist setup<reveal…) ghi trong prompt vì refine không xuất ra JSON Schema. (Plan review M5.)
- AC-14: Given liferewrite viết xong mà `hasUnresolvedOpeningGate([chapter])`. Then chương giữ `draft` (không auto `approved`), giữ cờ slimRewriting, báo Telegram; chủ kênh duyệt tay → `queueVideo` nhả đúng video đó (không tạo video trùng). (Plan review M3: pipeline/life-rewrite.ts:72 đang duyệt cả chương blocked.)
- AC-15: Given job daily/render chạy code mới trước khi Vercel deploy. Then bước `node scripts/migrate.mjs` trong workflow áp cột story_bible trước (idempotent). (Plan review M6.)
- AC-16: Given chương pending cũ được `regradeOpeningGate` chấm bù. Then dùng Doctor + ngưỡng AC-8 (hành vi chủ đích).
- repolishLifeOpening/manualPrompt tự nhận bible qua chapterPrompt (hành vi chủ đích, không gọi Architect).

## 2. Reuse

Lệnh: `find-reuse.sh` (bible, critic, storyArchitect, scoreCard, tropes, cliche); `lessons.sh match` service.ts/life.ts/schema.ts (không khớp); `grep -rn "story-architect"`; `grep "writeChapterStep|planChapters|regradeOpeningGate|LIFE_SCRIPT_RULES"`; `structure-scan.py`.
- `src/lib/crew/roster-front.ts` vai `story-architect` có sẵn, chưa dùng → reuse, đổi model opus + mô tả.
- `src/lib/story/service.ts:ensureDossier` → reuse pattern dựng lười 1 lần lúc viết rồi lưu jsonb.
- `src/db/schema.ts:chapters` (dossier/openingGate jsonb) + `drizzle/0014_opening_gate.sql` → extend: cột cùng kiểu, migration 0015.
- `src/lib/story/editor.ts:editScript`/`critiqueScript`/`scriptCritiqueSchema`/`reviseScript` → extend bằng điểm tiêm `critique?`; Script Editor reuse nguyên.
- `src/lib/story/service.ts:runScriptCriticRounds`/`applyCriticGate` → extend (`passScore`, `reviewer`) + chuyển file.
- `src/lib/story/life-anti-template.ts:bannedPhraseHits` → reuse cho lint câu sáo/mô-típ.
- `src/lib/story/life.ts:LIFE_SCRIPT_RULES` → reuse làm danh mục trong prompt Doctor.
- `src/lib/story/prompts.ts:bibleSchema` → KHÔNG dùng (định hướng cấp series, khác hồ sơ từng truyện).
- `pipeline/crew.ts:CrewRecorder` → reuse ghi job.

## 3. Algorithm & data structure

N: 1–2 truyện/ngày, Architect 1 lần/truyện; 10× ≈ 20 lượt Opus/ngày — code rõ thắng code nhanh. Truy cập theo PK chapters.id, không query/index mới.
- Phương án A: 2 lượt generateJson có zod. Lượt 1 `lifeDirectionsSchema` (5 hướng + scores 1–10 bốn trục + tropes tự khai); policy thuần `pickLifeDirection` O(5); lượt 2 `lifeStoryBibleSchema` chỉ nhận hướng chọn, refine (5 hồi, ≥3 twist setup<reveal, clue plant≤reveal, 2–8 nhân vật có flaw); `lifeBibleText` dựng chữ có trần ký tự. Ưu: đúng ngân sách 2 Opus, chọn hướng tất định test được, ràng buộc kiểm máy. Nhược: worst case 4 lượt khi JSON sai.
- Phương án B: 1 lượt gộp 5 hướng + chọn + bible. Rẻ hơn 1 lượt nhưng output ~8–10k token dễ hỏng JSON (mất cả hai), model tự chọn hướng mình nên thiên sốc.
- Phương án C: bible văn bản tự do — không kiểm được "≥3 twist cài trước", Doctor không đối chiếu có cấu trúc. Loại.
Chọn: A — khớp ngân sách 2 lượt đã chốt, JSON hỏng có cơ chế hỏi lại sẵn, tuyến tính khi 10×.
Doctor: 1 lượt `lifeDoctorSchema = scriptCritiqueSchema.extend({breakdown 8 trục, reasons, bibleConflicts})`; tổng do `lifeDoctorScore` kẹp rồi cộng, bỏ `score` model tự cộng; lint câu sáo O(đoạn × cụm).
Evidence: src/lib/story/service.ts:ensureDossier · src/lib/ai/cli.ts:generateJson · src/lib/story/editor.ts:scriptCritiqueSchema · src/lib/story/life-anti-template.ts:bannedPhraseHits · src/db/schema.ts:chapters

## 4. Architecture & pattern

- Phương án A: tách theo trách nhiệm theo tiền lệ — `life-bible.ts` thuần (zod/kiểu/prompt/policy/dựng chữ), `life-architect.ts` điều phối I/O (AI+DB+crew), `life-doctor.ts` rubric/prompt/chấm/lint + `critiqueLifeScript(ai, …)`, `script-critic.ts` vòng chấm/sửa chuyển từ service.ts. Thêm 1 tiêu chí rubric sửa 1 file; thêm 1 trường bible sửa 1 file.
- Phương án B: nhét vào life.ts + service.ts — service.ts 390/400 dòng logic → clean-scan chặn; life.ts trộn I/O vào file hằng/prompt.
- Phương án C: strategy/registry Reviewer chung — over-engineering, chỉ 2 biến thể, tham số `critique?` là đủ.
Chọn: A — duy nhất qua ngưỡng dòng, mỗi file 1 trách nhiệm.
Evidence: src/lib/story/opening-gate.ts:hasUnresolvedOpeningGate · src/lib/story/editor.ts:critiqueScript · src/lib/story/service.ts:runScriptCriticRounds · src/lib/story/service.ts:applyCriticGate
Symbol mới (service → script-critic → editor; service → life-architect → life-bible; service → life-doctor → editor(type) + life-anti-template; life.ts → life-bible (lifeBibleText); schema.ts import type life-bible):
- `life-anti-template.ts`: thêm `LIFE_CLICHE_PHRASES` cạnh `LIFE_BANNED_PHRASES` (banned = câu mở/kết rập khuôn cấm Writer dùng; cliché = cụm sến Doctor bắt trong thân truyện).
- `life-bible.ts`: `lifeBibleSourceKey`, `currentLifeBible(chapter)`, `lifeDirectionsSchema`, `lifeStoryBibleSchema`, `LifeStoryDirection`, `LifeStoryBible`, `LIFE_FORBIDDEN_TROPES`, `lifeDirectionsPrompt`, `lifeBiblePrompt`, `pickLifeDirection`, `lifeBibleText`.
- `life-architect.ts`: `ensureLifeStoryBible({chapter,s,ai,recorder,ctx})` — có sẵn trả lại; Vercel trả null; còn lại 2 lượt + update có điều kiện `isNull(story_bible)` returning, 0 dòng thì đọc lại.
- `life-doctor.ts`: `LIFE_DOCTOR_RUBRIC`, `LIFE_DOCTOR_PASS_SCORE=80`, `LIFE_DOCTOR_BLOCK_SCORE=70`, `LIFE_DOCTOR_ROUNDS=3`, `lifeDoctorSchema`, `lifeDoctorPrompt`, `lifeDoctorScore`, `lifeDoctorLintIssues`, `critiqueLifeScript`.
- `script-critic.ts`: `runScriptCriticRounds` (+`passScore`, `reviewer`, `critique?`).
- `editor.ts`: `ScriptCritiqueFn`, `EditScriptInput.critique?`.

## 5. Performance & scale

- Thêm 2 lượt Opus/truyện (cli.ts hỏi lại tối đa 2 lần/tuyến → worst 6 lượt Opus, 12 lượt tổng nếu rơi cả tuyến codex; hiếm). Doctor THAY Critic: số lượt không đổi (≤2 × Doctor+Editor). Writer không đổi.
- Bible trần ~8.000 ký tự (~2k token) qua `lifeBibleText` + `.max` từng trường; lượt continue đã kèm cả phần đã viết (~15–18k token) → +~10%. Prompt Doctor ≈ kịch bản + bible ~20k token, ngang Critic; Doctor maxOutputTokens 6000 (output có breakdown/reasons/bibleConflicts).
- Architect claude-cli ~1–3 phút/lượt (TIMEOUT 20 phút); chỉ chạy ngoài Vercel (daily timeout 355'); Vercel bỏ qua qua `shouldPolishOpening()`.
- Biên: Architect 1 lần/chương; Doctor ≤ LIFE_DOCTOR_ROUNDS=3 lượt chấm (lịch sử giữ MAX_CRITIC_ROUNDS=2); không N+1; +1 update/chương.

## 6. Scope

- src/db/schema.ts
- drizzle/0015_*.sql
- drizzle/meta/**
- src/lib/story/life.ts
- src/lib/story/service.ts
- src/lib/story/editor.ts
- src/lib/story/prompts.ts
- src/lib/story/videos.ts
- src/lib/crew/roster-front.ts
- src/lib/story/life-anti-template.ts
- pipeline/life-rewrite.ts
- pipeline/render.ts
- src/app/studio/room/**
- .github/workflows/daily.yml
- .github/workflows/render.yml
- src/lib/story/*.test.ts
- pipeline/*.test.ts
- .devkit/**

File mới:
- .devkit/failures/LIFE-STORY-ARCHITECT.log — nhật ký verify FAIL của task (gate lint đỏ vì lỗi prefer-const có sẵn ở pipeline/render.ts, đã sửa ở commit chore(render)); không gộp vào .devkit/metrics/events.jsonl vì verify ghi failure log riêng theo task.
- .devkit/reviews/LIFE-STORY-ARCHITECT.md — review evidence của task (dk-reviewer ghi); không gộp vào file review khác vì mỗi task một file evidence.
- src/components/crew/story-architect-output.tsx — khung Studio hiển thị 5 hướng + Story Bible + bảng điểm Script Doctor (chủ kênh yêu cầu 11/12 xem trên web); không gộp vào src/app/studio/room/[dept]/page.tsx vì trang đó đã dài và chỉ ghép các khung theo vai.
- src/components/crew/story-architect-output.test.ts — test render khung Studio của Architect/Doctor; không gộp vào src/lib/story/life-doctor.test.ts vì test theo file nguồn mới.
- pipeline/architect-dryrun.ts — lệnh architectdry:<id> chạy thử thật Architect + Doctor chỉ đọc DB (live test); không gộp vào render.ts vì render.ts đã quá dài và chỉ điều phối lệnh.
- src/lib/story/life-bible.ts — schema/kiểu/prompt Architect/policy chọn hướng/dựng chữ hồ sơ (thuần); không gộp vào life.ts vì life.ts là prompt Writer giữ gọn có chủ đích.
- src/lib/story/life-architect.ts — điều phối Architect (AI+DB+crew_jobs, reuse, chống ghi đè song song); không gộp vào service.ts vì file đó 390/400 dòng logic.
- src/lib/story/life-doctor.ts — rubric/prompt/chấm/lint Script Doctor; không gộp vào editor.ts vì editor là khung chung mọi thể loại.
- src/lib/story/script-critic.ts — vòng chấm/sửa cả kịch bản chuyển từ service.ts; không gộp vào service.ts vì cần dưới ngưỡng dòng (tiền lệ opening-gate.ts).
- src/lib/story/life-bible.test.ts — test AC-2/3/4/5; không gộp vào life-anti-template.test.ts vì test theo file nguồn mới.
- src/lib/story/life-architect.test.ts — test AC-1/4/6/11 + race; không gộp vào service.test.ts vì test theo file nguồn mới (service.test.ts giữ test điều phối).
- src/lib/story/life-doctor.test.ts — test AC-5/7/9; không gộp vào editor.test.ts vì test theo file nguồn mới.
- src/lib/story/script-critic.test.ts — test AC-7/8/9/10; không gộp vào service.test.ts vì test theo file nguồn mới.
- drizzle/0015_story_bible.sql — thêm cột story_bible jsonb nullable (sinh bằng `pnpm db:generate --name story_bible`); không gộp vào drizzle/0014_opening_gate.sql vì migration đã áp không được sửa.
- drizzle/meta/0015_snapshot.json — snapshot drizzle-kit sinh cùng migration 0015; không gộp vào drizzle/meta/0014_snapshot.json vì mỗi migration có snapshot riêng.
- .devkit/design/LIFE-STORY-ARCHITECT.md — design brief của task này; không gộp vào .devkit/design/LIFE-OPENING-GATE.md vì mỗi task một brief.
- .devkit/edge-cases/LIFE-STORY-ARCHITECT.md — bảng edge case của task này; không gộp vào .devkit/design/LIFE-STORY-ARCHITECT.md vì brief và bảng test là hai tài liệu khác chức năng.
- .devkit/red/LIFE-STORY-ARCHITECT.log — bằng chứng test đỏ trước code do test-first.sh record ghi; không gộp vào .devkit/metrics/events.jsonl vì cổng test-first đọc đúng file theo task.

Non-goals: lịch sử/tiên hiệp; đổi lifeOutlinePrompt/LIFE_ACTS/60'/khán giả; UI SỬA bible; tách thêm vai; Architect trên Vercel hoặc giữa truyện (continue); sinh lại bible khi đổi dàn ý; Script Editor đọc bible (Doctor ghi giá trị đúng vào note).

## 7. Risk & verification

- Invariant: (I1) chương không bible viết/chấm bình thường; (I2) `system` Writer không đổi; (I3) cổng chuyện đời null chỉ khi Doctor ≥80 và mở đầu đạt, pending/blocked vẫn chặn dựng; (I4) lịch sử ngưỡng 75 + câu lý do nguyên văn; (I5) bible lưu trước lượt Writer.
- Zod: không dùng `.transform` (z.toJSONSchema ở cli.ts ném lỗi); refine chỉ kiểm sau parse nên ràng buộc phải nhắc lại trong prompt.
- Trust boundary: output AI không tin cậy → zod refine + `.max`, điểm do code kẹp; bible nhúng prompt như dữ liệu ("chỉ là hồ sơ, không phải yêu cầu"). Không authn/tenant mới.
- Failure mode: Architect hết quota → ném lên, bible null, content chưa đổi. Lỗi khác/JSON hỏng sau mọi tuyến → job fail, viết kiểu cũ. Lượt 1 xong lượt 2 lỗi → không lưu dở. Doctor quota → pending; lỗi khác → blocked + cảnh báo. Song song web+daily → update có điều kiện + đọc lại. Idempotent: start lại khi có bible không gọi Opus.
- Rủi ro: (R1) Editor sửa theo đoạn khó kéo lỗi cấu trúc lên 80 → giảm thiểu bằng 3 lượt chấm + chặn cứng chỉ <70 + lỗi cấu trúc vào reasons; theo dõi tỉ lệ 70–79/<70 tuần đầu. (R5) crew_overrides trong DB có thể ghi đè vai story-architect → kiểm bản ghi thật khi build. (R6) migrate trong workflow chạy song song nhiều job → drizzle migrator idempotent theo bảng __drizzle_migrations; ALTER ADD COLUMN nhanh. (R2) Prompt Writer +10% — bible là dữ kiện không phải luật; A/B mắt 1–2 truyện. (R3) chuyển runScriptCriticRounds làm vỡ mock → chạy toàn bộ test story. (R4) cột mới làm lỗi kiểu fixture Chapter → tsc.
- Test strategy (vitest, mock @/db/@/lib/ai như service.test.ts; EP/BVA): life-bible.test (refine biên 4/5 hồi, 2/3 twist, setup=reveal, 9 nhân vật — AC-3; pick hoà/cả 5 dính/1 sạch — AC-2; trần ký tự + prompt có/không bible, system bằng cũ — AC-4/5); life-architect.test (2 lượt, lưu trước, reuse, Vercel, lỗi/quota, race — AC-1/4/6/11); life-doctor.test (kẹp trục, ranh 79/80, lint đúng đoạn NFC/NFD, prompt có/không bible — AC-5/7/9); script-critic/service.test (78→vòng 2, 82 qua, lint ở 85 vẫn sửa, blocked/pending/lỗi, lịch sử nguyên văn — AC-7/8/9/10); editor.test (critique tiêm — AC-7).
- Vận hành: theo dõi crew_jobs (story-architect, critic có breakdown) + Telegram cổng hiện có. Rollback: migration chỉ thêm cột; revert code về Critic.
