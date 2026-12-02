# Đoàn phim AI — thiết kế (1/12/2026)

## 1. Ý đồ và lý do

Chủ kênh muốn studio vận hành như **một đoàn phim chuẩn chỉ**: mỗi vị trí có một nhân viên AI chịu trách nhiệm, dùng AI mạnh nhất cho việc đó, quy trình chỉn chu → video chất lượng nhất, **thu hút và giữ chân** người xem; kèm **phân tích kỹ** để vòng cải tiến chạy nhanh nhất, ra sản phẩm nhanh nhất.

Hiện trạng (dò code 1/12/2026): pipeline đã có người viết (Claude), soát sử liệu, đạo diễn chia cảnh (task `scenes`, mặc định Gemini đứng đầu), vẽ ảnh (Grok/GPT), giọng (VieNeu), SEO (Claude + vidIQ). Nhưng **hậu kỳ chỉ có công cụ thực thi, không có ai ra quyết định chuyên môn**: nhịp, chuyển cảnh, zoom, nhạc, SFX, cold open đều là hằng số cứng (`storyboard.ts:37-38`, `history-audio.ts:10-79`, `history-coldopen.ts:8-17`, `render-timeline.ts:4-16`, `still.ts`, `sfx.ts`). QC chỉ là phép đo máy (`historyQc`, `pipeline/qc.ts`), **không ai xem video**. Không có vòng học từ số liệu người xem. Không có trang nhìn ra "ai đang làm gì".

Chủ kênh chọn **làm trọn một lượt** (không chia đợt giao hàng), theo cơ cấu hậu kỳ + bộ tiêu chí QC + thứ tự ưu tiên P0–P2 chủ kênh gửi.

## 2. Mục tiêu / không làm / phản mục tiêu

**Mục tiêu**
- G1. Sổ nhân sự: mọi vị trí có hồ sơ 10 trường (vai, trách nhiệm, kỹ năng, model, công cụ, trí nhớ, quyền, chuẩn vào/ra, chuẩn nghiệm thu, dự phòng); đổi model của từng vai trên web.
- G2. Hậu kỳ có AI ra quyết định: Film Editor sinh **bản dựng (EDL) dạng JSON**, code chỉ thực thi.
- G3. QC xem video thật (Gemini) + QC máy, chấm theo bộ tiêu chí có trọng số, nhận xét theo timestamp.
- G4. Vòng sửa: QC trả lỗi → Editor sửa EDL đoạn lỗi → dựng lại **chỉ đoạn đó** → QC lại, có giới hạn vòng.
- G5. Vòng cải tiến: Analyst đọc retention/CTR của video đã đăng → đối chiếu với EDL → **Sổ kinh nghiệm** (quy tắc có bằng chứng, chạy thử, giữ/gỡ theo số liệu) → các vai đọc sổ trước khi làm.
- G6. Studio có các "phòng": Command Center, Nhân sự AI, các phòng chuyên môn, GPU Center, Quy trình; mỗi video có **dòng công việc theo người**.
- G7. Áp cho cả 2 kênh chủ lực: lịch sử (`history-render`) và chuyện đời (`render.ts`/`render-kaggle`).

**Không làm**
- Không mua AI mới; chỉ dùng gói/khoá đang có: Claude gói (claude-cli), ChatGPT Plus (codex-cli), SuperGrok (OAuth), Gemini API key, vidIQ, Kaggle GPU, YouTube OAuth.
- Không có "Executive Producer" LLM tự do giao việc: điều phối là **code tất định** (quy trình cố định), LLM chỉ ra quyết định trong khung vai của nó.
- Không để AI viết lại code FFmpeg mỗi video: renderer cố định, AI chỉ sinh dữ liệu điều khiển.
- Không đụng kênh main (tiên hiệp).
- Workflow Builder **không** là trình kéo-thả đổi pipeline: chỉ xem quy trình, bật/tắt vai tuỳ chọn, đổi thứ tự AI dự phòng của vai.

**Phản mục tiêu (làm đúng kỹ thuật mà vẫn là thất bại)**
- Video ra chậm hơn hẳn hoặc kẹt hàng loạt vì QC/vòng sửa (hết quota Gemini → mọi video đứng).
- AI Editor làm video "loè loẹt" (chuyển cảnh/hiệu ứng dày đặc) trái phong cách kênh: lịch sử = trầm, giấy cũ sepia, khói/mực, nhịp vừa, không châm biếm; chuyện đời = tĩnh, cảm xúc.
- Sổ kinh nghiệm tự sinh quy tắc không có bằng chứng, hoặc quy tắc chồng chéo làm prompt phình.
- Sai sử vì Editor/Research chen nội dung: chỉ Writer + Fact Checker được đổi lời kể; Editor/QC không sửa lời.

## 3. Ràng buộc

- Quota: Claude gói (giới hạn phiên), Codex lượt gói, Grok hạn tuần (`grokcli quota`), Gemini API key (giới hạn theo phút/ngày — builder đo thật trước), Kaggle 1 tài khoản (ToS), tối đa 2 kernel GPU đồng thời, API không huỷ kernel. vidIQ **cạn credit** (3 credit tới 6/12/2026) → không dựa vidIQ cho retention.
- Vercel Hobby: 2 cron đã dùng hết → việc định kỳ mới chạy trong `/api/cron/daily` hoặc workflow GitHub `daily.yml`.
- GitHub Actions: repo còn public (phút free), có kế hoạch chuyển private (P6) → mọi bước mới phải ghi `⏱` để đo phút.
- DB: Supabase (production); migration `drizzle/NNNN_*.sql` + `_journal.json`, chạy khi build (`scripts/migrate.mjs`).
- Gemini hiện chỉ text (`src/lib/ai/gemini.ts`, `TextRequest` không có media) → cần đường gửi video (Files API).
- Tiến độ hiện ghi `videos.progress` qua `Tracker` (`pipeline/progress.ts`); UI flow ở `src/components/flow/*`, nav ở `src/lib/nav.ts`.

## 4. Các cách đã cân nhắc

| Cách | Mô tả | Đánh đổi | Quyết |
|---|---|---|---|
| A | Dựng đoàn trên pipeline hiện có: sổ nhân sự + mỗi khâu gắn vai; thêm vai ra quyết định (Editor/QC/Revision/Analyst…) dưới dạng bước tất định có đầu vào/ra JSON | Giữ pipeline đang chạy, đo được từng vai; ít "tự do" hơn đoàn agent | **Chọn** — chủ kênh yêu cầu làm trọn một lượt theo cách này |
| B | Executive Producer LLM tự điều phối các agent | Giống đoàn phim nhất nhưng tốn quota, khó đoán, khó gỡ lỗi, phải viết lại pipeline | Loại |
| C | Chỉ đổi tên bước thành vai + làm trang | Nhanh nhưng không thêm năng lực thật | Loại |

## 5. Sổ nhân sự (roster)

### 5.1 Dữ liệu

`src/lib/crew/roster.ts` (thuần, dùng được ở client): mảng `CrewRole` cố định trong code, mỗi vai:

```ts
type CrewRole = {
  id: CrewRoleId;              // "film-editor"...
  title: string;               // "Biên tập dựng phim"
  department: "management" | "development" | "production" | "post" | "growth" | "engineering";
  responsibilities: string[];
  skills: string[];
  models: AiRoute[];           // chuỗi AI mặc định (đầu = chính, sau = dự phòng)
  tools: string[];             // "ffmpeg", "resvg", "kaggle:whisperx"...
  memory: LessonScope[];       // vai đọc loại bài học nào trong Sổ kinh nghiệm
  permissions: string[];       // vd "sửa EDL", "KHÔNG sửa lời kể", "chặn đăng"
  input: string; output: string; // tên schema zod (xem §7)
  qualityGate: string;         // chuẩn nghiệm thu đo được
  fallback: string;            // khi thất bại thì làm gì
  channels: ("lich-su" | "chuyen-doi")[];
  optional?: boolean;          // vai bật/tắt được trên trang Quy trình
};
```

Ghi đè trên web: `app_settings["crew_overrides"]` = `{ [roleId]: { models?: AiRoute[]; enabled?: boolean } }`. Hàm `crewModels(roleId)` trả chuỗi AI (ghi đè thắng mặc định), dùng chung `RouterProvider` hiện có: mở rộng `AiTask` hoặc thêm tham số `routes` trực tiếp cho `generateText/generateJson` (builder chọn, miễn routing cũ của `story|summary|meta|scenes` không đổi hành vi).

### 5.2 Đội hình (mặc định — "AI mạnh nhất cho việc đó" trong các gói đang có)

| Bộ phận | Vai (id) | AI chính → dự phòng | Công cụ thực thi | Trạng thái |
|---|---|---|---|---|
| Quản lý | Executive Producer (`producer`) | code tất định; Claude viết bản tin ngày | workflow, Telegram | mới (bản tin + Command Center) |
| Phát triển nội dung | Research (`researcher`) | Grok (chat có X/web search) → Claude | Grok search, Wikipedia, YouTube Data | **mới** |
| | Story Architect (`story-architect`) | Claude | — | có (dàn ý/bible) → gắn vai |
| | Writer (`writer`) | Claude Opus → OpenRouter Gemma | — | có |
| | Critic (`critic`) | Codex GPT → Gemini (khác người viết) | — | **mới** (mở rộng `editor.ts` từ 300 từ đầu ra cả kịch bản) |
| | Script Editor (`script-editor`) | Claude | — | có (viết lại mở đầu) → mở rộng theo Critic |
| | Fact Checker (`fact-checker`, chỉ lịch sử) | Claude + Wikipedia | dossier | có |
| Sản xuất | Director (`director`) | Claude → Gemini | storyboard | có (đổi chuỗi mặc định: Claude trước) |
| | Character Designer (`character`) | Codex GPT (ảnh mẫu) | `hero.ts` | có cho kênh truyện; lịch sử: ảnh mẫu nhân vật lịch sử khi dùng tranh AI |
| | Archivist (`archivist`, lịch sử) | code | Commons | có |
| | Image Artist (`image-artist`) | Grok (lịch sử) / Codex (chuyện đời) → còn lại | `images.ts` | có |
| | Video Artist (`video-artist`) | LTX-Video (Kaggle, free); KHÔNG Grok video (tốn credit) | `kaggle/i2v` | **mới, tuỳ chọn, mặc định tắt** |
| | Voice (`voice`) | VieNeu → ivoi → Gemini TTS | Kaggle/CPU | có |
| Hậu kỳ | Post Supervisor (`post-supervisor`) | code tất định | điều phối hậu kỳ | mới (khung) |
| | **Film Editor** (`film-editor`) | Claude → Gemini | renderer + EDL | **mới, P0** |
| | Motion Designer (`motion`) | (thuộc EDL) Claude | máy quay, three.js | mới (trường EDL) |
| | Colorist (`colorist`) | Gemini (xem khung) | ffmpeg eq/curves | mới, P2 |
| | Sound Designer (`sound`) | Claude | ffmpeg + kho SFX + Kaggle AudioLDM2/MMAudio | mới, P1/P2 |
| | Music Supervisor (`music`) | Claude | kho nhạc hiện có | mới (trường EDL) |
| | Audio Engineer (`audio-engineer`) | code | loudnorm, DeepFilterNet (nếu đo có lợi) | có một phần |
| | Subtitle Editor (`subtitles`) | code + WhisperX (Kaggle) | căn phụ đề theo lời thật | mới, P1 |
| | Graphic Designer (`graphic`) | Codex GPT / Grok | thumbnail | có → gắn vai |
| | **QC** (`qc`) | Gemini (video) + code | Files API, ffmpeg đo | **mới, P0** |
| | Retention Editor (`retention`) | Claude + Gemini | số liệu retention | mới, P2 |
| Phát triển kênh | SEO (`seo`) | Claude + vidIQ (khi còn credit) | — | có |
| | Channel Manager (`channel-manager`) | code | YouTube/Facebook upload | có → gắn vai |
| | Analyst (`analyst`) | Gemini → Claude | YouTube Analytics API | **mới, P0 của vòng cải tiến** |
| Kỹ thuật | AI/GPU Engineer (`gpu-engineer`) | code | Kaggle quota, kernel, Grok/Codex quota | mới (GPU Center) |

## 6. Ghi nhận công việc (ai làm gì, tới đâu)

Bảng mới `crew_jobs`:

| cột | ý nghĩa |
|---|---|
| id | |
| video_id / chapter_id / series_id | gắn vào sản phẩm (nullable tuỳ vai) |
| role | `CrewRoleId` |
| status | `queued \| running \| done \| returned \| failed \| skipped` (`returned` = bị vai sau trả về) |
| attempt | lần thứ mấy (vòng sửa) |
| model | AI thật sự đã làm |
| started_at, finished_at | đo thời gian |
| summary | 1 dòng người đọc được ("Dựng 412 cảnh, 3 chuyển cảnh mực") |
| output | jsonb gọn (EDL, verdict QC, điểm…); lớn quá thì lưu release asset + đường dẫn |
| score | điểm nếu vai có chấm (QC, Critic) |
| run_url | job GitHub |

`pipeline/crew.ts`: `crew.start(role, ctx)` / `crew.done(job, {summary, output, score})` / `crew.returned(job, reason)` / `crew.fail(job, err)`; đồng thời tiếp tục ghi `Tracker` cũ (màn flow cũ không vỡ). Lỗi ghi DB chỉ cảnh báo, không làm hỏng render (như Tracker).

## 7. Hậu kỳ có AI ra quyết định

### 7.1 Bản dựng (EDL)

`src/lib/crew/edl.ts`: schema zod, **cùng một schema cho 2 kênh**, mỗi phần tử ứng một shot đã có (đạo diễn chia cảnh, thời lượng bám giọng đọc — Editor **không** đổi lời, không đổi tổng thời lượng):

```jsonc
{
  "version": 1,
  "shots": [{
    "shotId": "s012",                // khớp shot của đạo diễn
    "emotion": "tension|sadness|triumph|calm|awe|dread",
    "pace": "slow|normal|fast",      // Editor được tách/gộp shot trong biên [min,max] của kênh
    "camera": { "move": "hold|push_in|pull_out|pan_left|pan_right|tilt_up", "zoomFrom": 1.0, "zoomTo": 1.08 },
    "transitionIn": { "type": "cut|crossfade|ink|smoke|flash|dip_black", "seconds": 0.4 },
    "grade": "sepia_warm|sepia_cold|night|fire|neutral",   // Colorist có thể sửa sau
    "emphasis": ["title_card_slam", "freeze_frame"]       // danh sách đóng
  }],
  "music": [{ "from": 0, "to": 95.2, "mood": "epic_build", "gain": 0.22, "swellAt": [88.0], "dropAt": [] }],
  "sfx": [{ "type": "drum|shout|horn|fire|water|wind|thunder|impact|whoosh|rain", "at": 12.4, "duration": 2.0, "gain": 0.6 }],
  "coldOpen": { "shotIds": ["s201","s188","s240"], "seconds": 38 },
  "notes": "1–3 câu lý do dựng (hiện trên Studio)"
}
```

Quy tắc thực thi:
- Code **xác thực + kẹp** mọi giá trị vào biên của kênh (`channelStyle`: lịch sử chỉ cho `cut|ink|smoke|dip_black`, zoom ≤ 1.12, tối đa N chuyển cảnh không phải cut mỗi phút…; chuyện đời tương tự với bộ riêng). Giá trị lạ → mặc định hiện tại. EDL hỏng toàn bộ → dựng như hôm nay (hằng số cũ) + ghi `film-editor` = failed, video vẫn ra.
- Lịch sử: renderer cảnh (`scene-map/art/card/terrain`) nhận `camera`, `grade`; nối cảnh đổi từ `concat -c copy` sang ghép có chuyển cảnh **chỉ ở chỗ EDL đòi** (đoạn quanh mỗi chuyển cảnh render lại ngắn, phần còn lại vẫn copy) để không mất tốc độ đã đạt. Nhạc/SFX: `history-audio` đọc `music`/`sfx` của EDL thay `moodOfShot`/hằng số. Cold open đọc `coldOpen`.
- Chuyện đời: `render-timeline` nhận `camera`/`transitionIn`/`pace` thay `MOTIONS` xoay vòng/`FADE` cứng; manifest Kaggle (`buildRenderManifest`) mang thêm các trường này, `kaggle/render/run.py` thực thi (torch đã có crossfade/zoom; thêm ink/smoke = mặt nạ texture). Đường ffmpeg CPU dự phòng phải ra cùng kết quả.
- Film Editor nhận: kịch bản theo câu + mốc thời gian (cues), danh sách shot của đạo diễn, mood từng đoạn, **bài học active trong Sổ kinh nghiệm** cho `film-editor`, phong cách kênh. Video dài → Editor làm theo cửa sổ ~10 phút (mỗi cửa sổ một lượt gọi, kèm 30 giây trước/sau làm ngữ cảnh), ghép lại.

### 7.2 Sound / Music / Subtitle / Colorist / Motion / Video Artist

- Music Supervisor + Sound Designer: là phần `music`/`sfx` của EDL (Claude). Kho SFX: bộ hiện có (`sfx.ts`, `history-audio`) + **AudioLDM2 trên Kaggle** sinh thêm tiếng theo mô tả cho loại còn thiếu (cache theo mô tả, sinh một lần dùng mãi). MMAudio (âm thanh theo hình): **spike** — chỉ giữ nếu nghe thử hơn kho hiện có; không thì ghi kết luận vào spec này.
- Subtitle Editor: WhisperX (Kaggle GPU) căn mốc phụ đề theo giọng thật (thay silencedetect khi có), **chạy chung kernel TTS VieNeu** (GPU đã mở sẵn, không tốn slot mới); TTS lấy từ cache (không có kernel) → chạy faster-whisper CPU trên runner nếu đo ≤ 5 phút/giờ audio, không thì giữ mốc hiện tại. AudioLDM2: sinh một lần theo mô tả rồi cache vĩnh viễn (không chạy mỗi video). Mọi kernel mới ghi giờ GPU vào `recordGpuUsage`; GPU Center cảnh báo khi giờ GPU tuần > 70%.
- Audio Engineer: `loudnorm` giọng về −16 LUFS (đang có), kiểm clipping/khoảng lặng; DeepFilterNet chỉ bật nếu đo VieNeu có nhiễu (spike, mặc định tắt).
- Colorist (P2): Gemini xem 1 khung/cảnh (ảnh nhỏ) → gợi ý `grade` cho cảnh lệch tông so với kênh; code áp preset. Chạy trước bước dựng cuối.
- Motion Designer: trường `camera` của EDL; cảnh 3D (three.js) nhận đường máy từ EDL khi có.
- Video Artist (tuỳ chọn, **mặc định TẮT, KHÔNG dùng Grok video** — chủ kênh 1/12/2026: Grok làm clip tốn credit lắm, credit tuần để dành cho vẽ ảnh). Vai giữ trong sổ nhân sự với AI = LTX-Video trên Kaggle (`kaggle/i2v` đã có, miễn phí) cho tối đa K cảnh Editor đánh dấu `emphasis: hero_clip`; trần K mặc định 0. Grok video chỉ được thêm vào chuỗi khi chủ kênh tự bật trên web, kèm trần clip/tuần. Lỗi/hết lượt → giữ cảnh tĩnh.
- Real-ESRGAN / RIFE: **spike**; chỉ đưa vào nếu đo được lợi (ảnh tư liệu Commons độ phân giải thấp → Real-ESRGAN có thể có ích; RIFE gần như không có chỗ dùng với video tĩnh/bản đồ). Không có lợi đo được → không đưa vào pipeline, ghi kết luận.

## 8. QC và vòng sửa

### 8.1 QC máy (luôn chạy, là lớp chặn cứng)
Gộp `historyQc` + `pipeline/qc.ts` + thêm: mất tiếng (silencedetect dài bất thường), clipping (đỉnh > −1 dBTP), đứng hình (freezedetect), khung đen, sai thời lượng, phụ đề lệch (mốc phụ đề so với WhisperX nếu có). Trượt QC máy = lỗi kỹ thuật, không cần Gemini để biết.

### 8.2 QC AI (Gemini xem video)
- Đường gọi Gemini xem video, theo thứ tự: (1) **Gemini CLI đăng nhập gói Google AI Pro** (chủ kênh định mua 1/12/2026; provider `gemini-cli` đã có trong routing, secret `GEMINI_OAUTH_CREDS`) — builder phải thử CLI nhận file video (tham chiếu `@file`) ở chế độ không tương tác và trả JSON; (2) dự phòng: `src/lib/ai/gemini.ts` mở rộng upload qua Files API bằng `GEMINI_API_KEY`, `media_resolution` thấp. Chưa có gói Pro thì chạy (2).
- Gửi **bản proxy** (480p, giữ tiếng) chia đoạn ~10 phút (mốc thời gian chính xác hơn, vừa giới hạn). Mỗi đoạn trả:
```jsonc
{ "scores": { "visualMatch": 0-100, "pacing": 0-100, "characterConsistency": 0-100, "voice": 0-100,
              "musicSfx": 0-100, "retentionRisk": 0-100, "subtitles": 0-100, "technical": 0-100 },
  "issues": [{ "at": 312.5, "until": 318.0, "criterion": "pacing", "severity": "major|minor", "note": "...", "suggestion": "..." }] }
```
- Điểm tổng = trung bình có trọng số theo bảng chủ kênh: khớp lời 20%, cảm xúc & nhịp 20%, nhất quán nhân vật 15%, giọng 15%, nhạc & SFX 10%, giữ chân dự kiến 10%, phụ đề 5%, kỹ thuật 5% (lấy kết quả QC máy làm điểm kỹ thuật). Tiêu chí không áp dụng (vd nhân vật ở video chỉ có bản đồ) → chia lại trọng số.
- Ngưỡng (chưa hiệu chỉnh — lưu trong `app_settings["qc_thresholds"]`, sửa trên web): ≥ 90 đạt; 80–89 sửa nhẹ (1 vòng tự động cho lỗi major rồi qua); 60–79 vào vòng sửa; < 60 không nghiệm thu.
- Gemini không dùng được (hết quota/lỗi) → **không chặn video**: chỉ QC máy, ghi `qc` = skipped "chưa QC AI", áp chính sách duyệt §8.4. Mỗi lần skip báo Telegram; Command Center hiện tỉ lệ "chưa QC AI" 7 ngày, > 30% thì cảnh báo đỏ. Thứ tự ưu tiên quota Gemini: QC > Analyst > Colorist > Critic dự phòng (vai khác dùng Gemini chỉ khi QC trong ngày đã xong).

### 8.3 Vòng sửa (Revision Loop)
1. Lỗi `major` (và `minor` khi điểm < 80) gom theo shot (theo `at/until`).
2. Film Editor nhận lỗi + EDL cũ của các shot đó → trả EDL mới **chỉ cho các shot đó** (vấn đề do hình sai bối cảnh → được yêu cầu Image Artist vẽ lại ảnh shot đó với prompt có ghi chú lỗi).
3. Dựng lại **chỉ các shot đổi** (lịch sử: file cảnh riêng; chuyện đời: nhóm timeline chứa shot, dựng bằng **đường ffmpeg CPU tại chỗ** — đoạn sửa ngắn, không đẩy kernel Kaggle mới để khỏi tranh 2 slot GPU với render chính; ghép bằng cắt ở ranh giới nhóm, codec đồng nhất với bản Kaggle) → ghép lại → QC máy toàn bộ + QC AI **chỉ các đoạn đã sửa** (cửa sổ ±15 giây).
4. Tối đa **2 vòng**. Hết vòng mà chưa đạt ngưỡng → video `held` (giữ lại), Telegram báo kèm điểm + lỗi; không đăng tự động.
5. Mọi vòng ghi `crew_jobs` (attempt tăng, vai trả về = `returned`).

### 8.4 Duyệt trước khi đăng
Hiện video đủ điều kiện là tự đăng (`autoPublishEligible`, `pipeline/youtube.ts:106-116`). Chính sách mới (cài đặt theo kênh `app_settings["publish_policy"]`):
- `auto` — đạt ngưỡng QC thì tự đăng như hiện nay.
- `approve` — đạt ngưỡng thì vào hàng "Chờ duyệt" trên Command Center; chủ kênh bấm Duyệt/Trả về (trả về kèm ghi chú → vòng sửa với ghi chú đó làm issue).
- `hybrid` — **mặc định cho cả 2 kênh (chủ kênh chốt 1/12/2026)**: điểm QC ≥ 90 tự đăng; 80–89 vào hàng "Chờ duyệt"; < 80 sau vòng sửa vẫn chưa lên 80 → `held`. Video chỉ qua QC máy (QC AI bị skip) → vào hàng Chờ duyệt (không tự đăng khi chưa ai xem).

## 9. Vòng cải tiến (Analyst + Sổ kinh nghiệm)

- Nguồn số liệu: **YouTube Analytics API** (retention theo `elapsedVideoTimeRatio` → `audienceWatchRatio`, `relativeRetentionPerformance`; CTR thumbnail; views 48h/7 ngày) qua OAuth YouTube hiện có — cần thêm scope `yt-analytics.readonly` → chủ kênh **kết nối lại YouTube một lần** cho mỗi kênh. vidIQ chỉ dùng khi còn credit.
- Analyst chạy trong job daily (không thêm cron Vercel): video đăng ≥ 48h chưa phân tích → lấy đường retention → tìm các **điểm rơi** (độ dốc lớn nhất) → ánh xạ về shot/EDL/đoạn kịch bản tại mốc đó → Gemini/Claude viết nhận định.
- Sổ kinh nghiệm: bảng `crew_lessons` (id, role, channel, rule (1 câu, làm được), evidence jsonb (video, mốc, số đo), status `trial|active|retired`, created_at, trial_videos, metric_before, metric_after).
  - Analyst chỉ được đề xuất quy tắc **có bằng chứng** từ ≥ 2 video (hoặc 1 video có điểm rơi > ngưỡng); mỗi vai tối đa M quy tắc active (giữ prompt gọn).
  - N co giãn theo sản lượng kênh: N = 3 khi kênh ra < 4 video/2 tuần, N = 5 khi nhiều hơn; quy tắc trial quá 21 ngày chưa đủ N video thì đánh giá với số video đang có (ghi rõ "ít mẫu"). Vòng cải tiến không "ngủ" chờ đủ mẫu.
  - Quy tắc mới = `trial` cho N video kế tiếp của kênh → so retention trung bình 30s/2 phút và AVD% với N video trước → tốt hơn rõ thì `active`, không thì `retired`. Mọi chuyển trạng thái ghi lý do.
  - Writer, Director, Film Editor, Image Artist, SEO đọc quy tắc `active` + `trial` của vai mình khi làm.
- **Nguồn dữ liệu thị trường cho Research / SEO / theo dõi đối thủ (thay vidIQ đang cạn credit):** lõi là **YouTube Data API v3** (miễn phí ~10.000 đơn vị/ngày; đã có OAuth/khoá Google): tìm video theo từ khoá, thống kê view/tốc độ tăng view, outlier của kênh đối thủ, bình luận, transcript (nếu lấy được). Chủ kênh gợi ý (1/12/2026) các dự án mở miễn phí: Open-VidIQ, YouTube Niche Finder, Open Monitor YT, YouTube Marketing Skills, open-vidiq Agent (một số có MCP). **Spike**: builder chạy thử từng repo (còn bảo trì? giấy phép? chạy được trong GitHub Actions không cần trình duyệt? kết quả có hơn tự gọi YouTube Data API không?) → dùng được thì gắn làm công cụ của vai `researcher`/`seo`/`analyst`, không thì tự viết phần cần thiết trên YouTube Data API; ghi kết luận vào spec. vidIQ MCP giữ làm nguồn phụ khi còn credit.
- Theo dõi đối thủ (vai `researcher`): danh sách kênh tham chiếu theo kênh (vd Thanh Pahm, kênh Nhật về Lữ Thuận cho lịch sử; Tiểu Hồ Review cho chuyện đời) → mỗi ngày lấy video mới + tốc độ view → video vượt trung bình kênh đó ≥ X lần là "outlier" → Research tóm lý do (đề tài, tiêu đề, thumbnail, thời lượng) → đề xuất đề tài/tiêu đề cho Writer/SEO, hiện ở Phòng Nghiên cứu.
- Retention Editor (P2): trước khi dựng, đọc EDL + kịch bản + sổ kinh nghiệm → dự báo đoạn có rủi ro rơi → gợi ý Editor sửa (một lượt).
- Đo tốc độ đoàn: từ `crew_jobs` — thời gian mỗi vai, tỉ lệ bị trả về, điểm QC trung bình theo tuần, thời gian từ "duyệt chương" đến "đăng". Command Center chỉ ra **nút thắt** (vai có tổng thời gian lớn nhất / bị trả về nhiều nhất).
- Producer viết **bản tin ngày** (Claude, ngắn) gửi Telegram + hiện trên Command Center: video ra hôm qua, điểm QC, số liệu mới, quy tắc mới/được giữ/bị gỡ, nút thắt.

## 10. Studio: các phòng

Nav (`src/lib/nav.ts`) thêm nhóm **Đoàn phim**; trang cũ giữ nguyên.

| Trang | Đường dẫn | Nội dung |
|---|---|---|
| Command Center | `/studio` | Ai đang làm gì (job running theo vai), hàng chờ, Chờ duyệt (nếu policy approve), nút thắt tuần, bản tin ngày, cảnh báo quota |
| Nhân sự AI | `/studio/crew`, `/studio/crew/[role]` | Thẻ từng nhân viên theo bộ phận; hồ sơ 10 trường; đổi chuỗi model, bật/tắt vai tuỳ chọn; thống kê (số việc, thời gian TB, tỉ lệ trả về, điểm); việc gần đây |
| Phòng Nghiên cứu / Viết / Đạo diễn / Mỹ thuật / Âm thanh / Dựng / QC / Marketing | `/studio/room/[dept]` | Danh sách việc của các vai trong phòng, kèm đầu ra đọc được (đề tài đề xuất, kịch bản + nhận xét Critic, bảng cảnh, ảnh, EDL dạng dòng thời gian, phiếu QC có mốc bấm nhảy tới video) |
| GPU Center | `/studio/gpu` | Kaggle giờ GPU tuần, kernel đang chạy/xếp hàng, hạn mức Grok/Codex/Gemini/Claude, phút Actions 7 ngày |
| Quy trình | `/studio/workflow` | Sơ đồ quy trình theo kênh (các vai, thứ tự, vòng sửa); bật/tắt vai tuỳ chọn; ngưỡng QC; chính sách đăng |
| Sổ kinh nghiệm | `/studio/lessons` | Quy tắc theo vai, trạng thái, bằng chứng, trước/sau |
| Trang video | `/videos/[id]` (tab mới) | **Dòng công việc theo người**: làn theo vai, khối theo thời gian, vòng sửa thấy rõ (QC → Editor → dựng lại), bấm khối xem đầu ra |

Dùng hệ thiết kế hiện có của Studio (component Select mới, BrandIcon…). Dữ liệu đọc từ `crew_jobs`, `crew_lessons`, `app_settings`, Kaggle/Grok quota.

## 11. Thứ tự xây trong một lượt

Một lượt liên tục, nhưng theo thứ tự phụ thuộc để mỗi bước kiểm được:
1. Sổ nhân sự + `crew_jobs` + `crew.ts` + gắn các vai **đang có** (không đổi hành vi) + Command Center/Nhân sự/trang video tab "theo người".
2. P0: EDL + Film Editor (lịch sử trước, chuyện đời sau) → QC máy gộp → Gemini video QC → Revision Loop → chính sách đăng.
3. P0 cải tiến: YouTube Analytics + Analyst + Sổ kinh nghiệm + bản tin ngày.
4. P1: Critic toàn kịch bản, Sound/Music qua EDL, Subtitle WhisperX, Graphic gắn vai, Research (Grok).
5. P2: Colorist, Retention Editor, Video Artist (tuỳ chọn), AudioLDM2; spike MMAudio, Real-ESRGAN, RIFE, DeepFilterNet (giữ hay bỏ theo số đo).
6. Các phòng còn lại, GPU Center, Quy trình, Sổ kinh nghiệm UI.

Mỗi bước: test đơn vị cho phần thuần (schema/kẹp EDL, chấm điểm, chọn shot sửa, trạng thái quy tắc), chạy thật 1 video mỗi kênh trước khi coi là xong; log `⏱` cho mọi vai mới.

## 12. Để builder tự quyết
- Prompt cụ thể từng vai; tên file/thư mục ngoài các tên đã nêu; cách vẽ UI chi tiết.
- Cách gắn chuỗi AI theo vai vào `RouterProvider` (mục 5.1).
- Kích thước cửa sổ Editor/QC, N/M của Sổ kinh nghiệm, tham số kẹp EDL theo kênh (đo trên video thật, bám phong cách kênh).
- Kết luận các spike (ghi lại vào spec).

## 13. Câu hỏi còn mở

- Q1 — chính sách đăng mặc định: **đã chốt `hybrid`** (§8.4).

### Quyết định của người viết spec sau builder check (chủ kênh xem lại)
- Vòng sửa chuyện đời dựng đoạn sửa bằng CPU tại chỗ, không đẩy kernel Kaggle mới (§8.3).
- WhisperX đi chung kernel TTS; AudioLDM2 sinh một lần + cache; cảnh báo GPU tuần > 70% (§7.2).
- N của Sổ kinh nghiệm co giãn theo sản lượng (§9).
- Gemini skip → Telegram + cảnh báo tỉ lệ; ưu tiên quota Gemini cho QC (§8.2).

## 14. Bổ sung 2/12/2026 — Màn dựng chỉnh tay (Xưởng xuất video)

Chủ kênh yêu cầu thêm trong cùng đợt: màn dựng kiểu timeline (như CapCut) trên Studio để xem và CHỈNH bản dựng rồi xuất lại.
- Trang `/studio/edit/[videoId]`: khung xem trước (video đã dựng + nhảy theo mốc), các track: Hình (shot theo EDL — ảnh/bản đồ/thẻ, chuyển cảnh), Nhạc (đoạn mood), SFX, Phụ đề (chỉ xem), Lời kể (chỉ xem).
- Sửa được (ghi vào EDL, qua `clampEdl` theo phong cách kênh): chuyển cảnh, máy quay, màu, nhạc (mood/gain/swell), SFX (thêm/xoá/dời), cold open (chọn shot), đổi ảnh một shot (vẽ lại bằng AI với ghi chú, hoặc tải ảnh lên). KHÔNG sửa lời kể, không đổi tổng thời lượng.
- Nút "Dựng lại": lưu EDL sửa tay (crew job `film-editor` model "người", attempt+1) → dispatch `render.yml` với `rerender:<videoId>` → pipeline chỉ dựng lại các shot đổi bằng đúng cơ chế vòng sửa (Task 11/11b) → QC máy + QC AI các đoạn đổi → quyết định theo chính sách đăng.
- Nút "Xuất video": tải bản đã dựng (release asset) / đăng ngay nếu đã đạt.
- Undo/redo trong phiên sửa; lưu nháp EDL vào `app_settings` khoá `edl_draft:<videoId>` trước khi bấm dựng lại.
- Nhân vật biết nói từ ảnh sheet (ảnh chủ kênh gửi): NGOÀI đợt này — làm thiết kế riêng sau.
