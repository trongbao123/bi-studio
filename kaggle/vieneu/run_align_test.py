"""Kiểm nhanh `run_align()` KHÔNG BAO GIỜ ném ra ngoài, dù lỗi ở đâu trong bước căn WhisperX — không cần cài
whisperx/torch/soundfile thật, không chạy GPU. Chạy: `python3 kaggle/vieneu/run_align_test.py` (từ gốc repo).
"""
import sys
import types
import unittest
from unittest import mock

# run.py (module chính) import numpy/soundfile ở mức module — giả soundfile nếu máy kiểm không có (Kaggle có sẵn).
sys.modules.setdefault("numpy", types.ModuleType("numpy"))
sys.modules.setdefault("soundfile", types.ModuleType("soundfile"))
sys.path.insert(0, "kaggle/vieneu")
import run as vieneu_run  # noqa: E402 — phải chèn sys.path trước


def jobs(align_text: str = "xin chào") -> dict:
    return {"device": "cpu", "voice": "Đức Trí", "alignment_voice": "vieneu-Đức Trí", "align": True, "items": [{"i": 0, "text": align_text}]}


def results(ok: bool = True) -> dict:
    return {"items": [{"i": 0, "ok": ok, "audio_s": 1.0}]}


class RunAlignNeverRaises(unittest.TestCase):
    """`run_align` là bước PHỤ sau kernel TTS (việc CHÍNH) — lỗi ở đây dù loại gì cũng không được làm hỏng kernel."""

    def test_thieu_whisperx_module_not_found(self):
        """`import whisperx` thất bại — bắt rộng Exception (không chỉ ImportError) → không ném."""
        with mock.patch.dict(sys.modules, {"whisperx": None}):
            vieneu_run.run_align(jobs(), results())

    def test_load_align_model_nem_runtimeerror(self):
        """Model căn nạp lỗi RuntimeError (ví dụ CUDA OOM) — không phải ImportError — vẫn không ném."""
        fake = types.ModuleType("whisperx")
        fake.load_align_model = mock.Mock(side_effect=RuntimeError("CUDA OOM"))
        with mock.patch.dict(sys.modules, {"whisperx": fake}):
            vieneu_run.run_align(jobs(), results())

    def test_align_chunk_nem_loi_la(self):
        """1 đoạn căn lỗi kiểu bất thường (KeyError, không phải lỗi WhisperX thường gặp) — không ném."""
        fake = types.ModuleType("whisperx")
        fake.load_align_model = mock.Mock(return_value=(object(), object()))
        fake.load_audio = mock.Mock(side_effect=KeyError("boom"))
        with mock.patch.dict(sys.modules, {"whisperx": fake}):
            vieneu_run.run_align(jobs(), results())

    def test_doan_doc_hong_khong_xuat_phu_de_thieu(self):
        fake = types.ModuleType("whisperx")
        fake.load_align_model = mock.Mock(return_value=(object(), object()))
        with mock.patch.dict(sys.modules, {"whisperx": fake}):
            with mock.patch.object(vieneu_run.json, "dump") as dump:
                vieneu_run.run_align(jobs(), results(ok=False))
                dump.assert_not_called()


if __name__ == "__main__":
    unittest.main()
