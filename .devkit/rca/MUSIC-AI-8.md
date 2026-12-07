# RCA MUSIC-AI-8

- failure: fix:e0de6d8
- investigator: self
<!-- lần fail: fix-commit — re-check vòng 2 (minor 1): kernel cài ACE-Step không ghim, không kiểm file đầu ra. Gốc ở kaggle/acestep/run.py, file khác hẳn RCA-1..7, nên không phải lần vá thứ 2 cho cùng lỗi. -->

## Triệu chứng

`pip install git+https://github.com/ace-step/ACE-Step.git` lấy `main` hiện thời: mỗi lượt có thể là một commit khác (có thể đổi `requirements.txt` kéo torch của image Kaggle) và tham số/`save_path` đã đọc nguồn có thể lệch. Ngoài ra kernel coi bài là "ok" ngay khi `pipe(...)` không ném, dù file `music-<key>.wav` không có (pipeline ghi thư mục/đường dẫn khác) — không dòng log nào cho biết vì sao TS không thấy file.
Tái hiện: `python -m unittest discover -s kaggle/acestep -p test_run.py` (đỏ ở `.devkit/red/MUSIC-AI-F8.log`).

## Root cause

Gốc: kaggle/acestep/run.py:23
- Vì sao: `ACESTEP_PACKAGE` trỏ vào nhánh mặc định thay vì commit; `generate` không trả/kiểm đường dẫn file mà pipeline ghi.
- Vì sao: ACE-Step không có tag/release, nên "bản ổn định" chỉ xác định được bằng commit; còn `save_path` có hai nghĩa (file hoặc thư mục, `save_wav_file` ở commit 1bee4c9f5b), kernel không xác nhận nghĩa nào đã xảy ra.

## Giả thuyết bị loại

- `save_path` là thư mục nên phải gom file theo timestamp — phép thử: đọc `pipeline_ace_step.save_wav_file` ở commit 1bee4c9f5b43: chỉ khi `os.path.isdir(save_path)` mới nối tên timestamp, còn lại ghi đúng đường dẫn → `save_path` là file khi trỏ tới đường dẫn chưa tồn tại; loại.
- `pip install` kéo đổi torch — phép thử: `requirements.txt` ở commit đó để `torch`, `torchaudio`, `torchvision` không ghim phiên bản (chỉ `transformers==4.50.0`) nên pip giữ bản đã có; không cần `--no-deps`.

## Impact

Sweep: `git diff --name-only main` + `grep -rn "acestep/run.py\|musicgen" pipeline src scripts --include=*.ts --include=*.mts` — chỉ `pipeline/music-generate.ts` (hằng `ACESTEP_SCRIPT`) đọc file này như một script đẩy lên Kaggle, hợp đồng `jobs.json` → `music-<key>.wav` + `results.json` + log `MTS_MUSIC` không đổi; mọi dòng caller do tool liệt kê (danh sách >50) chỉ khớp tên chung `main`/`log`/`run`, không import kernel này.

## Cùng lớp lỗi

Pattern: `grep -rn "pip.*install" kaggle pipeline --include=*.py --include=*.ts`
- kaggle/audioldm/run.py:1: ok — dùng diffusers có sẵn trên image, không `pip install` từ git
- kaggle/acestep/run.py:23: fixed — ghim commit

## Regression test

Test: kaggle/acestep/test_run.py
Red: .devkit/red/MUSIC-AI-F8.log
<!-- Red log: commit test (đổi file Test:) SAU lần fail, rồi: test-first.sh record --label F8 -- <lệnh chạy test> -->
