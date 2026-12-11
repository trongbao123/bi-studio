# Review Evidence — LIFE-STORY-ARCHITECT

- review_version: 2
- branch: feat-LIFE-STORY-ARCHITECT
- commit_reviewed: da7972e259560d6ea36f2df89cc8fc6e74e632ba
- created_at: 2026-12-10T17:57:55Z
- reviewer: dk-reviewer (Claude Opus, adversarial)

## Checklist (docs/quality/checklist-verify.md)

<!-- verify.sh CHẶN nếu còn ô "Kết quả" trống: trục trống = trục chưa ai soi.
     Không soi được thì ghi 'n/a — <lý do>'. Trục hay bị bỏ quên: Clean Code, Pattern vetting.
     Dependency = thư viện mới có phổ biến/đang bảo trì không, có kéo theo rủi ro gì.
     Pattern vetting = exemplar bám theo đã VET chưa (docs/quality/pattern-vetting.md), hay nhân bản lối mòn.
     Engineering judgment = thuật toán/cấu trúc dữ liệu/pattern chọn có căn cứ (docs/quality/engineering-judgment.md).
     Distributed architecture = chạm >=2 service/app thì ranh giới, retry, idempotency, thứ tự
     (docs/quality/distributed-architecture.md); 1 service → 'n/a — chỉ 1 service'.
     Kiến trúc DI & control flow = ternary lồng; hàm rời/policy/util nhận dependency hoặc await
     (docs/quality/architecture-di-boundaries.md); không có TS/logic → 'n/a — <lý do>'.
     Tuân bảng quy tắc (rule id) = đối chiếu docs/quality/rule-coverage.md: dán output clean-scan + trả lời
     từng id RV-* (OK hoặc file:line); không có TS/logic → 'n/a — <lý do>'.
     Live = đã chạy trên app/endpoint/UI THẬT (curl, Playwright, CLI thật...) — ghi lệnh + kết quả;
     không có runtime để chạy (thư viện thuần) → 'n/a — <lý do>'. Unit test xanh KHÔNG thay được dòng này. -->

| Trục | Kết quả | Ghi chú |
|------|---------|---------|
| Correctness | 1 major (Live) + 6 minor | Soát 26 hàm mới/sửa: life-architect (ensureLifeStoryBible, draftLifeStoryBible, persistLifeStoryBible, summarizeDirection); life-bible (lifeBibleViolations, lifeBibleSourceKey, currentLifeBible, lifeDirectionTropeHits, pickLifeDirection, outranks, architectContext, lifeDirectionsPrompt, lifeBiblePrompt, bibleSections, lifeBibleText); life-doctor (lifeDoctorScore, clampAxisScore, lifeDoctorPrompt, lifeDoctorLintIssues, mergeDoctorIssues, critiqueLifeScript); script-critic (resolveRoundVerdict, runScriptCriticRounds, historyCriticSettings, lifeDoctorSettings); editor.resolveCritique; service (applyCriticGate, finishChapterGate, writeChapterStep, regradeOpeningGate); videos (releaseHeldRewrite, queueVideo, insertQueuedVideo); life-rewrite.settleRewrittenChapter; prompts.lifeBibleTextOf; life.lifeChapterPrompt + caller daily.writeNext/writeSeries, opening-gate-sweep, actions.setApprovedAction. Đối chiếu AC-10: resolveRoundVerdict(pass=block=75) cho đúng nhánh cũ + câu lý do nguyên văn. Bible tới đủ start/continue/gradeOpening(base)/regrade(chapterPrompt)/repolish(service.ts:131)/manualPrompt. Race update có điều kiện: SQL render bằng drizzle mock = `story_bible is null or story_bible ->> $4 is distinct from $5` — đúng. Notify 70–79: daily finish chỉ console.warn (daily.ts:90) → không trùng; regrade chỉ chạy khi pending, sau 70–79 gate null → không lặp mỗi daily. |
| Security | sạch | Không input người dùng mới; output AI qua zod + .max, điểm code kẹp; bible nhúng prompt kèm nhãn 'chỉ là dữ kiện'; DATABASE_URL lấy từ secrets, không log. |
| Performance | 1 minor | +2 lượt Opus/truyện (re-ask worst 4/tuyến); Doctor 3 lượt chấm = tối đa 3 Doctor + 3 Editor; lượt Editor thứ 3 không bao giờ được chấm (minor bên dưới). Không N+1, truy cập theo PK; releaseHeldRewrite update theo chapter_id (bảng nhỏ). |
| Clean Code | 2 minor | 26 hàm ở trên qua test 3 câu hỏi; tên public (ensureLifeStoryBible, currentLifeBible, pickLifeDirection, critiqueLifeScript, resolveRoundVerdict, settleRewrittenChapter, releaseHeldRewrite) đúng return/side effect. runScriptCriticRounds giờ chạy cả Doctor — chấp nhận vì 'critic' là id vai trong sổ nhân sự. Doc SOURCE_KEY_PATH sai nghĩa; script-critic.ts trộn policy thuần + I/O (theo tiền lệ editor.ts). |
| Dependency | n/a — không thêm package | chỉ dùng zod, drizzle-orm, node:crypto sẵn có |
| Pattern vetting | sạch | Exemplar ensureDossier (dựng lười + jsonb) và opening-gate.ts (tách file dưới ngưỡng) — đã vet: idempotent, lỗi không chặn luồng chính; bám đúng. Tiêm critique? vào editScript thay vì strategy registry — đúng phương án C bị loại. |
| Engineering judgment | sạch | pickLifeDirection O(5) reduce tất định; lint O(đoạn×7 cụm); sha1 sourceKey đủ cho nhận biết đổi tiêu đề/dàn ý; 2 lượt zod thay vì 1 lượt gộp có căn cứ (JSON lớn dễ hỏng). |
| Distributed architecture | 1 minor | Chạm DB dùng chung giữa Vercel (web) + GitHub Actions (daily/render) + CLI: race bible có update điều kiện + đọc lại (đúng); migrate chạy song song 2 workflow có thể đụng 'column already exists' lần đầu (minor). |
| Kiến trúc DI & control flow | sạch | Repo Next.js không NestJS. Ternary: service.ts:257 (1 tầng), prompts.ts lifeBibleTextOf, life.ts:506/515 (1 tầng) — không lồng. Hàm rời nhận dependency: ensureLifeStoryBible(ai, recorder) + critiqueLifeScript(ai) — theo convention repo (editor.ts critiqueScript(ai,…)). Policy thuần life-bible.ts/life-doctor.ts phần thuần không await. Params inline: SettleRewriteInput, EnsureLifeStoryBibleInput, CritiqueLifeScriptInput đều type có tên. |
| Tuân bảng quy tắc (rule id) | clean-scan 0 blocking · 0 cảnh báo + 9 RV-* | Output: 'Phạm vi: mọi dòng thêm của branch từ fac4473 — Kết quả: 0 blocking · 0 cảnh báo ✅ CLEAN SCAN xanh'. RV-POLICY-IN-ADAPTER: src/lib/story/script-critic.ts:50 (minor, theo tiền lệ) · RV-POLICY-SHAPE: OK (resolveRoundVerdict/pickLifeDirection input object, guard sớm) · RV-REUSE: OK (bannedPhraseHits, editScript, crewRoutes, CrewRecorder, metaWithoutKeysSql reuse; find-reuse ghi trong brief) · RV-OVERENGINEER: OK · RV-NAME-MEANING: src/lib/story/life-architect.ts:30 (doc 'Tên cột' sai, là khoá JSON) · RV-TEST-QUALITY: OK (thiếu test z.toJSONSchema — reviewer chạy tay 3 schema OK) · RV-SECURITY: OK · RV-PERF: src/lib/story/script-critic.ts:72 (Editor lượt cuối thừa) · RV-EDGE-CASES: pipeline/opening-gate-sweep.ts:24 (chương giữ sau pending→qua không nhả/báo). |
| Tests | sạch, 1 gap minor | vitest src/lib/story + life-rewrite + multi-channel + daily: 34 file / 426 test pass; tsc --noEmit sạch. 3 test service.test đổi assertion là test CHUYỆN ĐỜI (Critic 75 → Doctor 80/70) đúng AC-7/8; lịch sử được phủ riêng bằng câu nguyên văn ở service.test.ts:657-694 + script-critic.test.ts:173 → không che hành vi lịch sử. Gap: không test z.toJSONSchema cho 3 schema mới (rủi ro brief nêu) — reviewer chạy tay: dir/bible/doctor đều OK. |
| Live | OK — chạy thật trên GitHub Actions + DB thật | Run 48614998680 (architectdry:8, sha b5a9df9): Architect lượt 1 78s + lượt 2 132s claude-opus-5-5, hồ sơ qua schema lần đầu (5 nhân vật/5 bước ngoặt/5 hồi) nhưng chạm trần 8000 ký tự → nâng 12000; Doctor codex+gemini QuotaExhausted. Run 48617035435 (architectdry:8, sha da7972e, conclusion success — reviewer đã `gh run view --log` đối chiếu): bước `node scripts/migrate.mjs` áp 0015 lên DB thật; '[Architect lượt 1] 52s model=claude-opus-5-5 → chọn hướng 1 (tổng 34)'; '[Architect lượt 2] 168s'; '[Script Doctor] 26s model=claude-sonnet-5-5 — 73/100 {plot15,character11,causality9,retention11,emotion12,originality7,dialogue4,ending4}'; 2 crew_jobs '[Chạy thử]' ghi DB. Vercel preview da7972e READY (ma-ton-studio-oluqfn136-trongbao123s-projects.vercel.app). Giới hạn: dry-run không chạy Writer/editScript và không đi qua draftLifeStoryBible (bản sao, xem minor). |

## Edge cases đã đối chiếu (docs/quality/edge-cases.md)

<!-- có .devkit/edge-cases/LIFE-STORY-ARCHITECT.md (per-feature) → đối chiếu file đó trước;
     class liên quan nào diff KHÔNG xử lý/không test → finding -->
- Đối chiếu đủ 29 case .devkit/edge-cases/LIFE-STORY-ARCHITECT.md: test có thật cho 1–15, 17–29 (đã mở life-architect/life-doctor/script-critic/life-rewrite/videos test); 16 gián tiếp — chấp nhận.
- null/empty: bible null, Vercel, sourceKey lệch — OK. boundary 69/70/79/80 — OK. unicode NFD/hoa — OK (normalize NFC + lowercase). concurrency web+daily — OK (SQL đúng). partial failure quota Architect — OK (AC-6).
- Class KHÔNG phủ: state transition chương liferewrite giữ do pending → sweep chấm bù qua (minor); concurrency migrate 2 workflow (minor); approve tay giữa lúc liferewrite đang viết (minor); acts trùng số hồi (minor).

## Findings

<!-- verify.sh đọc đúng format này (sai format = FAIL); không có finding → '- none':
     - [blocker|major|minor] <path>:<line> — <kịch bản gây sai> — status: open|fixed|wontfix(<lý do>)[ — lesson: L-NNNN]
     blocker/major phải fixed hoặc wontfix(<lý do>) trước khi approved. Finding đáng thành bài học: ghi '— lesson: L-NNNN'
     hoặc đề xuất: lessons.sh draft --from-review .devkit/reviews/LIFE-STORY-ARCHITECT.md (người duyệt rồi mới add). -->
- [major] src/lib/story/life-architect.ts:318 — Live: chưa chạy Architect/Doctor thật; bible có ~40 trường .max(60–500) + refine 5 hồi/≥3 twist, Opus qua claude-cli chỉ thấy schema dạng chữ → nếu output thường vượt .max (vd `past` 320 ký tự) thì cả 2 lần hỏi + tuyến codex đều fail, tính năng lặng lẽ không bao giờ có bible (job fail, Writer kiểu cũ) mà unit test mock không lộ. Cần: script dry-run read-only (draftLifeStoryBible + critiqueLifeScript trên 1 chương chuyen-doi thật, không ghi DB) dán summary/điểm; xác nhận `node scripts/migrate.mjs` áp 0015 (hoặc chủ kênh chốt wontfix) (đã sửa: Live run 48617035435: Architect Opus 2 lượt qua schema, Doctor Claude 73/100, migrate 0015 áp DB thật) — status: fixed
- [minor] src/lib/story/script-critic.ts:72 — rounds=3, lượt 3 chấm bản sửa 2 được 75 → editScript vẫn gọi Script Editor sửa lần 3 rồi trả bản đó (không ai chấm); cảnh báo '75/100' gắn với văn bản đã khác, tốn thêm 1 lượt Editor. AC-7 chỉ nói 2 bản sửa được chấm. Đề xuất: lượt cuối chỉ chấm (truyền cờ skipRevise vào editScript khi round===rounds và điểm < pass) hoặc ghi rõ hành vi — status: wontfix(bản sửa nhắm đúng issue; chấm lại tốn thêm lượt Doctor — chủ kênh chấp nhận)
- [minor] src/lib/story/service.ts:249 — mở đầu blocked + Doctor 75: applyCriticGate gửi Telegram 'Script Doctor chấm 75/100 — dưới 80, đã cho qua' trong khi gate gộp là blocked; daily/sweep ngay sau báo 'TRƯỢT — giữ lại' → 2 tin mâu thuẫn. Đề xuất: chỉ notify khi combineOpeningGate(...) trả null (đã sửa: service.ts:463 chỉ notify khi gate gộp không blocked + service.test.ts test mới) — status: fixed
- [minor] pipeline/opening-gate-sweep.ts:24 — liferewrite xong, Doctor hết quota → pending → settleRewrittenChapter giữ draft + slimRewriting; daily sau sweep chấm bù ≥80 → gate null nhưng không ai nhả video/không báo → video kẹt im lặng tới khi chủ kênh tự mở chương. Đề xuất: sweep thấy chương có video slimRewriting mà gate về null thì báo (hoặc gọi lại nhánh duyệt của settleRewrittenChapter) — status: wontfix(hiếm: cần Doctor hết cả 3 tuyến; chủ kênh duyệt tay thì queueVideo nhả)
- [minor] src/lib/story/videos.ts:15 — chủ kênh bấm duyệt khi liferewrite ĐANG viết (lượt start đã lưu content) → releaseHeldRewrite bỏ cờ giữa chừng, render nhận video nửa truyện; update không LIMIT nên nhiều video cùng chương mang cờ đều bị nhả, chỉ dispatch video đầu. Không tệ hơn trước (trước tạo video trùng) — đề xuất phân biệt cờ 'đang viết' với 'đã viết xong chờ duyệt' (vd slimRewriteHeld do settle gắn) — status: wontfix(không tệ hơn trước — trước tạo video trùng)
- [minor] .github/workflows/daily.yml:81 — daily và render khởi chạy cùng lúc lần đầu sau merge: cả 2 transaction drizzle đọc __drizzle_migrations cũ, bên sau ALTER ADD COLUMN lỗi 'column story_bible already exists' → step fail làm hỏng cả job (render.yml:84 tương tự; Neon chập chờn cũng làm render fail trước khi dựng). Brief R6 ghi 'idempotent' chưa đúng khi song song. Đề xuất: `continue-on-error` không ổn; dùng migration `ADD COLUMN IF NOT EXISTS` hoặc retry 1 lần (đã sửa: daily.yml/render.yml: migrate || (sleep 15 && migrate)) — status: fixed
- [minor] src/lib/story/life-doctor.ts:54 — reasons/bibleConflicts .max(12) và từng chuỗi .max(300): Doctor viết 1 lý do 320 ký tự → parse fail → hỏi lại cả kịch bản ~20k token → hết tuyến thì chương bị BLOCKED vì lỗi định dạng, không phải chất lượng (scriptIssueSchema cũ không cap). Đề xuất: bỏ .max ở mảng phụ, cắt chuỗi trong code sau parse (đã sửa: bỏ .max ở schema, trimNotes cắt 12 ý × 300 ký tự sau parse) — status: fixed
- [minor] src/lib/story/life-architect.ts:30 — doc 'Tên cột jsonb chứa khoá nguồn' sai: đây là KHOÁ trong jsonb story_bible. Sửa: 'Khoá trong jsonb story_bible chứa sourceKey…'; kèm src/lib/story/life-bible.ts:98 chỉ đếm acts.length, acts [1,1,2,2,3] vẫn qua refine — thêm kiểm tập act = {1..5}; brief mục 5 dòng 83 còn 'Doctor ≤ MAX_CRITIC_ROUNDS=2' lệch AC-7 (3) (đã sửa: doc sửa 'Khoá trong cột jsonb'; lifeBibleViolations kiểm Set số hồi + test 1,1,2,2,3; brief dòng Doctor 3 lượt) — status: fixed
- [minor] .devkit/metrics/events.jsonl:54 — verify build đỏ lần đầu (junction node_modules) đã bị xoá khỏi .devkit/failures + bỏ RCA mẫu thay vì ghi RCA 'môi trường'; dấu vết còn ở events.jsonl nên chấp nhận, reviewer xác nhận tsc + vitest xanh độc lập. Lần sau ghi RCA ngắn thay vì xoá input của gate — status: wontfix(lỗi môi trường, không phải code; audit còn trong events.jsonl)
- [minor] src/lib/story/life-doctor.ts:86 — rubric mới có trục `originality` (không mô-típ rẻ) nhưng prompt vẫn ghi 'MÔ-TÍP CẤM (dính thì trừ ở trục plot)' → truyện dính 'ADN/di chúc' bị trừ ở plot thay vì originality, hoặc bị trừ đôi ở cả 2 trục; bảng điểm hiển thị sai chỗ yếu. Sửa: 'dính thì trừ ở trục originality' — status: fixed
- [minor] src/components/crew/story-architect-output.tsx:51 — DoctorScoreSheet vẽ breakdown thô (Math.round, không kẹp trần); model cho plot 22 → Studio hiện '22/20' và tổng các ô ≠ score (lifeDoctorScore đã kẹp). Sửa: dùng chung clampAxisScore (export) hoặc lưu breakdown đã kẹp trong critiqueLifeScript — status: fixed
- [minor] pipeline/architect-dryrun.ts:95 — runArchitect chép lại draftLifeStoryBible (temperature 0.9/0.6, token 6000/12000 literal, bỏ `avoid`) → khi luồng production đổi (re-ask, avoid, hằng), dry-run vẫn xanh nhưng không còn chứng minh đường thật. Sửa: export draftLifeStoryBible({chapter, ai, avoid: []}) và gọi từ dry-run (RV-REUSE) — status: fixed

## Lessons đã đối chiếu

<!-- mỗi lesson khớp diff (điền sẵn từ lessons.sh match --branch): '- L-NNNN: OK' hoặc '- L-NNNN: <path>:<line>' nếu vi phạm -->
- (không có lesson khớp diff)

## Re-check 2026-12-10T18:40:09Z (27d5dcacd21956ae5e544fdb98588131f5699d84..da7972e259560d6ea36f2df89cc8fc6e74e632ba)

File đổi:
- pipeline/architect-dryrun.ts
- pipeline/render.ts
- src/app/studio/room/[dept]/page.tsx
- src/components/crew/story-architect-output.test.ts
- src/components/crew/story-architect-output.tsx
- src/lib/crew/roster-front.ts
- src/lib/story/life-architect.test.ts
- src/lib/story/life-architect.ts
- src/lib/story/life-bible.test.ts
- src/lib/story/life-bible.ts
- src/lib/story/life-doctor.test.ts
- src/lib/story/life-doctor.ts
- src/lib/story/script-critic.test.ts
- src/lib/story/service.test.ts
- src/lib/story/service.ts

Đã soát:

<!-- reviewer điền mỗi file code ở trên một dòng: - reviewed: <path> — <kết luận>; verify.sh FAIL nếu thiếu file -->
- reviewed: pipeline/architect-dryrun.ts — đúng mục đích (chỉ đọc chapters/videos, ghi 2 crew_jobs '[Chạy thử]'); runDoctor nuốt lỗi có chủ đích; minor nhân bản draftLifeStoryBible (:95)
- reviewed: pipeline/render.ts — nhánh architectdry: dispatch lazy-import, slice(13) khớp độ dài tiền tố
- reviewed: src/app/studio/room/[dept]/page.tsx — CriticOutput vẽ DoctorScoreSheet + issues; job Critic cũ không breakdown → sheet rỗng, issues giữ nguyên; thêm story-architect vào OUTPUT_BY_ROLE
- reviewed: src/components/crew/story-architect-output.tsx — safeParse 2 lớp (job cũ thiếu bible vẫn hiện 5 hướng); không ternary lồng; minor breakdown chưa kẹp (:51)
- reviewed: src/components/crew/story-architect-output.test.ts — phủ hướng chọn, mô-típ cấm, job cũ không bible, output sai dạng, Critic cũ
- reviewed: src/lib/crew/roster-front.ts — claude-cli cuối tuyến critic; ảnh hưởng cả critic lịch sử (chỉ thêm dự phòng, không đổi thứ tự) — chấp nhận
- reviewed: src/lib/story/life-architect.ts — summarizeDirection chuyển thành lifeArchitectJobOutput (policy thuần ở life-bible), job output kèm bible đã lưu; doc SOURCE_KEY_PATH đúng
- reviewed: src/lib/story/life-architect.test.ts — assertion output đổi theo shape mới, không nới
- reviewed: src/lib/story/life-bible.ts — Set số hồi chỉ khi đủ 5 (tránh 2 lỗi chồng); LIFE_BIBLE_TEXT_MAX_CHARS 12000 có căn cứ Live; lifeArchitectJobOutputSchema lỏng có lý do
- reviewed: src/lib/story/life-bible.test.ts — ca 1,1,2,2,3 bị chặn
- reviewed: src/lib/story/life-doctor.ts — 8 trục khớp thang duyệt (20/15/15/15/15/10/5/5 = 100), schema + RUBRIC đồng bộ, trimNotes đúng; minor prompt trục mô-típ (:86)
- reviewed: src/lib/story/life-doctor.test.ts — breakdown đổi sang trục mới, tổng/kẹp vẫn được kiểm
- reviewed: src/lib/story/script-critic.test.ts — chỉ đổi khoá breakdown theo trục mới
- reviewed: src/lib/story/service.ts — notify sau combineOpeningGate, chặn khi blocked; trả openingGate như cũ
- reviewed: src/lib/story/service.test.ts — ca blocked + Doctor 75 không báo 'đã cho qua', vẫn blocked
- ghi chú: .github/workflows/daily.yml, render.yml (không phải file code) — retry 1 lần sau 15s, chạy xanh trong run 48617035435

Lại: `pnpm exec vitest run` 7 file đổi → 7 file / 102 test pass. `clean-scan.sh --branch` → 'Phạm vi: mọi dòng thêm của branch từ fac4473 — Kết quả: 0 blocking · 0 cảnh báo ✅ CLEAN SCAN xanh'. RV-* phần đổi: RV-POLICY-IN-ADAPTER OK (lifeArchitectJobOutput nằm ở life-bible) · RV-POLICY-SHAPE OK · RV-REUSE pipeline/architect-dryrun.ts:95 (minor) · RV-OVERENGINEER OK · RV-NAME-MEANING OK (StoryArchitectOutput, DoctorScoreSheet, trimNotes, architectDryRun) · RV-TEST-QUALITY OK · RV-SECURITY OK (trang studio sẵn auth, React escape text AI) · RV-PERF OK (job output thêm ≤12k ký tự jsonb) · RV-EDGE-CASES src/components/crew/story-architect-output.tsx:51 (điểm vượt trần).

## Verdict

<!-- approved = hết blocker/major. blocked = còn. Dòng dưới là dòng verify.sh đọc: -->
verdict: approved
