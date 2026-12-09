"""So `apply_grade` (torch) với bộ lọc ffmpeg thật của preset (pipeline/scene-grade.ts) trên ảnh mẫu.
Chạy: python -m unittest discover -s kaggle/render -p test_grade.py   (cần torch + ffmpeg; thiếu thì bỏ qua)."""
import importlib.util
import os
import re
import shutil
import subprocess
import tempfile
import unittest

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SPEC = importlib.util.spec_from_file_location("render_run", os.path.join(HERE, "run.py"))
run = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(run)

try:
    import torch
except ImportError:
    torch = None

SCENE_GRADE_TS = os.path.join(HERE, "..", "..", "pipeline", "scene-grade.ts")
FFMPEG = os.environ.get("FFMPEG", "ffmpeg")
# Sai số trung bình kênh cho phép (thang 0..1): xấp xỉ màu, không bit-exact.
MEAN_TOLERANCE = 0.04
CONST_FOR_GRADE = {"sepia_warm": "SEPIA_WARM", "sepia_cold": "SEPIA_COLD", "night": "GRADE_NIGHT", "fire": "GRADE_FIRE"}


def ffmpeg_filter_of(const_name: str) -> str:
    with open(SCENE_GRADE_TS, encoding="utf-8") as f:
        text = f.read()
    return re.search(rf'const {const_name} = "([^"]+)"', text).group(1)


def sample_image() -> np.ndarray:
    """Ảnh 96×64: 6 mảng màu (da, trời, cỏ, đỏ, xám tối, xám sáng) + dải xám — phủ bóng/trung/sáng và vài sắc."""
    colors = [(200, 150, 120), (90, 140, 210), (70, 130, 60), (190, 50, 40), (50, 50, 55), (220, 220, 215)]
    img = np.zeros((64, 96, 3), dtype=np.uint8)
    for i, c in enumerate(colors):
        img[:48, i * 16:(i + 1) * 16] = c
    img[48:, :, :] = np.linspace(0, 255, 96, dtype=np.uint8)[None, :, None]
    return img


def ffmpeg_apply(img: np.ndarray, filt: str) -> np.ndarray:
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = os.path.join(tmp, "in.png"), os.path.join(tmp, "out.png")
        Image.fromarray(img).save(src)
        subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-vf", f"{filt},format=rgb24", dst], check=True)
        return np.asarray(Image.open(dst).convert("RGB"))


@unittest.skipIf(torch is None, "không có torch")
@unittest.skipIf(shutil.which(FFMPEG) is None, "không có ffmpeg")
class GradeMatchesFfmpeg(unittest.TestCase):
    def test_mean_channels_close_to_ffmpeg(self):
        img = sample_image()
        rgb = torch.from_numpy(img.copy()).permute(2, 0, 1).unsqueeze(0).float() / 255
        for grade, const in CONST_FOR_GRADE.items():
            with self.subTest(grade=grade):
                expected = ffmpeg_apply(img, ffmpeg_filter_of(const)).astype(np.float64).reshape(-1, 3).mean(axis=0) / 255
                got = run.apply_grade(rgb, grade, torch)[0].permute(1, 2, 0).reshape(-1, 3).mean(dim=0).numpy().astype(np.float64)
                self.assertLess(float(np.abs(got - expected).max()), MEAN_TOLERANCE, f"{grade}: torch={got} ffmpeg={expected}")

    def test_neutral_and_unknown_unchanged(self):
        rgb = torch.rand(1, 3, 8, 8)
        for grade in (None, "neutral", "khong-co"):
            self.assertTrue(torch.equal(run.apply_grade(rgb, grade, torch), rgb))


if __name__ == "__main__":
    unittest.main()
