"""Kernel Kaggle dựng video dài (pipeline/render-kaggle.ts đẩy lên; chạy thử trên máy: `python run.py --local DIR`).

KHÔNG chứa secret, không gọi API của app. Thay cho chuỗi ffmpeg zoompan → xfade → eq/vignette/ass → libx264:
  ảnh → torch (GPU) tự sinh từng khung: máy quay (affine + grid_sample) → crossfade → eq + vignette (đúng công thức ffmpeg)
  → phụ đề karaoke vẽ bằng PIL rồi alpha-composite → yuv420p thô → ffmpeg h264_nvenc → ghép tiếng m4a (-c:a copy).
ffmpeg chỉ làm đúng 2 việc đó, không có bộ lọc nào chạy trên CPU (spike P0: eq+vignette+ass ở CPU chỉ 55 fps vì 4 nhân).

Dữ liệu (dataset private, thư mục có manifest.json): manifest.json, images.tar (img-<i>.jpg), mix.m4a, font.ttf, subtitles.py.
Ra (/kaggle/working): video.mp4 + results.json. Log: dòng `MTS_RENDER ...`.
Không GPU: MTS_NO_GPU, mã 3. Thiếu dữ liệu: MTS_NO_INPUT, mã 4. Không có NVENC: MTS_NO_NVENC, mã 5.
"""
import argparse
import bisect
import glob
import json
import math
import os
import queue
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import urllib.request
from collections import OrderedDict
from typing import Optional

import numpy as np
from PIL import Image, ImageDraw, ImageFont

subtitles = None  # nạp trong main() từ thư mục dataset

WORK = "/kaggle/working"
# BtbN: ghim theo tag phát hành CỤ THỂ (link "latest" trượt, n7.1 đã 404). Tag cuối tháng được BtbN giữ lâu (bản hằng ngày bị xoá sau ~30 ngày).
FFMPEG_URL = "https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-10-31-12-59/ffmpeg-n8.1.3-27-g8dca1586f4-linux64-gpl-8.1.tar.xz"
FFMPEG_DIR = "/tmp/ffmpeg-btbn"
BATCH = 8
QUEUE_DEPTH = 24
SOURCE_CACHE = 4
VIGNETTE_ANGLE = math.pi / 6


def log(text: str) -> None:
    print(text, flush=True)


def die(mark: str, message: str, code: int) -> None:
    log(f"{mark} {message}")
    sys.exit(code)


# ───────────────────────── Tông màu EDL (grade) ─────────────────────────
# Ánh xạ từ pipeline/scene-grade.ts (GRADE_FILTERS) sang phép toán tensor; xấp xỉ, không bit-exact.
# mixer = ma trận 3×3 của colorchannelmixer (hàng R,G,B); contrast/brightness/saturation = eq; balance = rs/gs/bs của colorbalance (chỉ bóng tối).
GRADES = {
    "sepia_warm": {"mixer": [[.393, .769, .189], [.349, .686, .168], [.272, .534, .131]], "contrast": 1.08, "brightness": -0.03},
    "sepia_cold": {"mixer": [[.393, .669, .289], [.349, .586, .268], [.372, .434, .231]], "contrast": 1.05, "brightness": -0.02, "saturation": 0.9},
    "night": {"contrast": 1.1, "brightness": -0.12, "saturation": 0.75, "balance": [-0.05, 0.02, 0.08]},
    "fire": {"contrast": 1.1, "brightness": 0.0, "saturation": 1.15, "balance": [0.12, 0.02, -0.08]},
}
# colorbalance (vf_colorbalance.c): trọng số vùng bóng = clip((1/3 − l)·4 + 0,5)·0,7 với l = (max+min)/2 của RGB.
LUMA_CODE_MIN, LUMA_CODE_SPAN = 16.0, 219.0
BALANCE_SHADOW_PIVOT, BALANCE_SLOPE, BALANCE_SCALE = 0.333, 4.0, 0.7


def apply_grade(rgb, grade: Optional[str], torch):
    """RGB 0..1 (N,3,H,W) → RGB đã đổi tông theo preset `grade`; grade lạ/None/neutral → trả nguyên."""
    spec = GRADES.get(grade or "")
    if not spec:
        return rgb
    if "mixer" in spec:
        m = torch.tensor(spec["mixer"], dtype=rgb.dtype, device=rgb.device)
        rgb = torch.einsum("ij,njhw->nihw", m, rgb).clamp(0, 1)
    if "contrast" in spec or "brightness" in spec:
        luma = (0.299 * rgb[:, 0] + 0.587 * rgb[:, 1] + 0.114 * rgb[:, 2]).unsqueeze(1)
        # ffmpeg eq chạy trên mã Y dải hẹp (16..235), không phải luma 0..1: đổi sang mã → áp contrast/brightness → đổi lại.
        code = (LUMA_CODE_MIN + LUMA_CODE_SPAN * luma) / 255
        code = (code - 0.5) * spec.get("contrast", 1.0) + 0.5 + spec.get("brightness", 0.0)
        new_luma = ((code * 255 - LUMA_CODE_MIN) / LUMA_CODE_SPAN).clamp(0, 1)
        sat = spec.get("saturation", 1.0)
        rgb = (new_luma + (rgb - luma) * sat).clamp(0, 1)
    elif "saturation" in spec:
        luma = (0.299 * rgb[:, 0] + 0.587 * rgb[:, 1] + 0.114 * rgb[:, 2]).unsqueeze(1)
        rgb = (luma + (rgb - luma) * spec["saturation"]).clamp(0, 1)
    if "balance" in spec:
        light = (rgb.amax(dim=1, keepdim=True) + rgb.amin(dim=1, keepdim=True)) / 2
        weight = ((BALANCE_SHADOW_PIVOT - light) * BALANCE_SLOPE + 0.5).clamp(0, 1) * BALANCE_SCALE
        shift = torch.tensor(spec["balance"], dtype=rgb.dtype, device=rgb.device).view(1, 3, 1, 1)
        rgb = (rgb + shift * weight).clamp(0, 1)
    return rgb


# ───────────────────────── Dựng khung bằng torch ─────────────────────────


class Renderer:
    def __init__(self, manifest: dict, base: str, torch, dev: str, mode: str):
        self.m, self.base, self.torch, self.dev, self.mode = manifest, base, torch, dev, mode
        self.W, self.H, self.fps = manifest["w"], manifest["h"], manifest["fps"]
        self.up = manifest["upscale"]
        self.shots = manifest["timeline"]["shots"]
        self.starts = [s["startFrame"] for s in self.shots]
        self.sources: OrderedDict = OrderedDict()
        self.images: OrderedDict = OrderedDict()
        self.layers: OrderedDict = OrderedDict()
        sub = manifest["subtitle"]
        self.font_size = sub["fontSize"]
        self.font = ImageFont.truetype(os.path.join(base, manifest["font"]), subtitles.libass_em(self.font_size))
        self.overlays = subtitles.build_overlays(manifest["cues"], self.fps)
        self.overlay_starts = [o.first for o in self.overlays]
        self.title = self._title_overlay(manifest.get("titleCard"))
        self.gain = self._vignette_gain() if manifest["vignette"] else None

    # ---- nguồn ảnh ----
    def _image(self, idx: int):
        torch = self.torch
        if idx in self.images:
            self.images.move_to_end(idx)
            return self.images[idx]
        im = Image.open(os.path.join(self.base, "images", f"img-{idx}.jpg")).convert("RGB")
        t = torch.from_numpy(np.asarray(im).copy()).to(self.dev).permute(2, 0, 1).unsqueeze(0).float().div_(255)
        self.images[idx] = t
        while len(self.images) > SOURCE_CACHE:
            self.images.popitem(last=False)
        return t

    def _source(self, shot: dict):
        """Ảnh → crop logo → crop khung máy ảo → phóng phủ kín khung 2× → cắt (iw-ow)/2, (ih-oh)*0.3 → làm nét (unsharp 5×5 trên luma)."""
        torch, F = self.torch, self.torch.nn.functional
        key = (shot["image"], json.dumps(shot["frame"]), shot.get("grade"))
        if key in self.sources:
            self.sources.move_to_end(key)
            return self.sources[key]
        img = self._image(shot["image"])
        h, w = img.shape[-2:]
        crop_h = int(h * self.m["logoCrop"]) & ~1
        img = img[:, :, :crop_h, :]
        frame = shot["frame"]
        if frame and frame["w"] < 1:
            cw, ch = int(w * frame["w"]) & ~1, int(crop_h * frame["w"]) & ~1
            cx, cy = int(w * frame["x"]) & ~1, int(crop_h * frame["y"]) & ~1
            img = img[:, :, cy : cy + ch, cx : cx + cw]
        ih, iw = img.shape[-2:]
        tw, th = self.W * self.up, self.H * self.up
        new_w, new_h = max(tw, round(iw * th / ih)), max(th, round(ih * tw / iw))
        img = F.interpolate(img, size=(new_h, new_w), mode="bicubic", align_corners=False, antialias=new_w < iw).clamp_(0, 1)
        ox, oy = (new_w - tw) // 2, int((new_h - th) * 0.3)
        img = img[:, :, oy : oy + th, ox : ox + tw]
        if self.m["sharpen"]:
            luma = (0.299 * img[:, 0] + 0.587 * img[:, 1] + 0.114 * img[:, 2]).unsqueeze(1)
            delta = luma - F.avg_pool2d(luma, 5, stride=1, padding=2, count_include_pad=False)
            img = (img + delta).clamp_(0, 1)
        # Grade EDL áp lên ảnh nguồn của TỪNG cảnh (sau làm nét, như CPU: grade nằm trong file cảnh) → crossfade trộn hai cảnh đã đổi màu riêng.
        img = apply_grade(img, shot.get("grade"), torch)
        self.sources[key] = img.contiguous()
        while len(self.sources) > SOURCE_CACHE:
            self.sources.popitem(last=False)
        return self.sources[key]

    # ---- máy quay ----
    def _theta(self, shot: dict, on: int):
        """Tham số affine (grid_sample) cho khung `on` của cảnh — cùng biểu thức zoompan (z, x, y) trong render.ts motionExpr.
        `shot["zoom"]` (Film Editor, chuyện đời — task-7-brief.md) đè hằng số `manifest["zoom"]` khi có; thiếu field (manifest cũ) thì giữ hằng số."""
        zoom, frames, motion = shot.get("zoom", self.m.get("zoom", 0.06)), shot["frames"], shot["motion"]
        e = 0.5 - 0.5 * math.cos(math.pi * on / frames)
        z = {"in": 1 + zoom * e, "out": 1 + zoom - zoom * e}.get(motion, 1 + zoom)
        iw, ih = self.W * self.up, self.H * self.up
        vw, vh = iw / z, ih / z
        x0, y0 = iw / 2 - vw / 2, ih / 2 - vh / 2
        if motion == "left":
            x0 = (iw - vw) * e
        elif motion == "right":
            x0 = (iw - vw) * (1 - e)
        elif motion == "up":
            y0 = (ih - vh) * (1 - e)
        return [[vw / iw, 0.0, (2 * x0 + vw) / iw - 1], [0.0, vh / ih, (2 * y0 + vh) / ih - 1]]

    def _mix_transition(self, kind: str, old, rgb, p):
        """Hoà khung cũ/mới qua tiến độ `p` (0..1) theo kiểu chuyển cảnh (`PlannedShot.fx`, task-7-brief.md):
        `fade` = crossfade tuyến tính (hành vi hôm nay); `dip_black` khớp CHÍNH XÁC công thức `fadeblack` của
        ffmpeg `vf_xfade.c` (z = 2p; p<0.5 → A·(1−z); p≥0.5 → B·(z−1)) — đường ffmpeg CPU dùng
        `xfade=transition=fadeblack` (xem `xfadeNameOf` ở render.ts) nên 2 đường phải RA CÙNG HÌNH."""
        if kind != "dip_black":
            return old * (1 - p) + rgb * p
        to_black = (old * (1 - 2 * p)).clamp(0, 1)
        from_black = (rgb * (2 * p - 1)).clamp(0, 1)
        return self.torch.where(p < 0.5, to_black, from_black)

    def _camera(self, shot: dict, ons: list):
        torch, F = self.torch, self.torch.nn.functional
        theta = torch.tensor([self._theta(shot, on) for on in ons], dtype=torch.float32, device=self.dev)
        grid = F.affine_grid(theta, (len(ons), 3, self.H, self.W), align_corners=False)
        src = self._source(shot)
        return F.grid_sample(src.expand(len(ons), -1, -1, -1), grid, mode=self.mode, padding_mode="border", align_corners=False)

    # ---- màu ----
    def _vignette_gain(self):
        """ffmpeg vignette=PI/6: nhân Y và (C−128) với cos⁴(PI/6 · d/dmax), d tính từ tâm (đo khớp ffmpeg ≤1 mã)."""
        torch = self.torch
        ys = torch.arange(self.H, device=self.dev, dtype=torch.float32).view(-1, 1)
        xs = torch.arange(self.W, device=self.dev, dtype=torch.float32).view(1, -1)
        d = torch.hypot(xs - self.W / 2, ys - self.H / 2) / math.hypot(self.W / 2, self.H / 2)
        return torch.cos(VIGNETTE_ANGLE * d) ** 4

    def _grade(self, rgb):
        """RGB → YUV mã; eq=contrast=1.05:saturation=1.08 rồi vignette. Trả (Y, Cb, Cr) toàn độ phân giải."""
        y, cb, cr = subtitles.rgb_to_yuv_codes(rgb.clamp(0, 1))
        # ffmpeg eq: contrast quanh 0,5 của thang 0..255 (đo trên video thật: lệch ≤1 mã so với đồ thị ffmpeg ở vùng giữa khung).
        y = (((y / 255 - 0.5) * 1.05 + 0.5) * 255).clamp(0, 255)
        cb, cr = (cb - 128) * 1.08, (cr - 128) * 1.08
        if self.gain is not None:
            y, cb, cr = y * self.gain, cb * self.gain, cr * self.gain
        return y, cb + 128, cr + 128

    # ---- phụ đề / thẻ tên ----
    def _layer(self, overlay_index: int):
        if overlay_index in self.layers:
            return self.layers[overlay_index]
        overlay = self.overlays[overlay_index]
        layer = subtitles.draw_cue(self.font, overlay.words, self.W, self.H, self.font_size, self.m["subtitle"]["marginV"], self.torch, self.dev)
        self.layers[overlay_index] = layer
        while len(self.layers) > 6:
            self.layers.popitem(last=False)
        return layer

    def _subtitle_at(self, f: int):
        k = bisect.bisect_right(self.overlay_starts, f) - 1
        for i in (k, k - 1):
            if i >= 0 and self.overlays[i].first <= f < self.overlays[i].last:
                return i
        return None

    def _blend(self, planes, b: int, layer_yuv, alpha, x: int, y: int):
        h, w = alpha.shape[-2:]
        for c, plane in enumerate(planes):
            region = plane[b, y : y + h, x : x + w]
            plane[b, y : y + h, x : x + w] = region * (1 - alpha[0]) + layer_yuv[c] * alpha[0]

    def _title_overlay(self, spec):
        if not spec:
            return None
        torch = self.torch
        font = ImageFont.truetype(os.path.join(self.base, self.m["font"]), spec["fontSize"])
        lines = spec["text"].split("\n")
        line_h = font.getmetrics()[0] + font.getmetrics()[1]
        widths = [font.getlength(t) for t in lines]
        block_w, block_h = max(widths), line_h * len(lines)
        pad = 12
        w, h = int(block_w + 2 * pad + 10), int(block_h + 2 * pad + 10)
        im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        for k, t in enumerate(lines):
            d.text((pad + 5, pad + 5 + k * line_h), t, font=font, fill=(255, 255, 255, 255), stroke_width=5, stroke_fill=(0, 0, 0, 204))
        arr = np.asarray(im)
        alpha = torch.from_numpy(arr[..., 3].copy()).to(self.dev).float().div_(255).unsqueeze(0)
        yuv = torch.stack(subtitles.rgb_to_yuv_codes(torch.from_numpy(arr[..., :3].copy()).to(self.dev).float().div_(255).permute(2, 0, 1)))
        x, y = int((self.W - block_w) / 2 - pad - 5), int((self.H - block_h) / 2 - pad - 5)
        return {"alpha": alpha, "yuv": yuv, "x": x, "y": y, "start": spec["start"], "seconds": spec["seconds"]}

    def _title_alpha(self, f: int):
        t = self.title
        if not t:
            return None
        rel = f / self.fps - t["start"]
        if rel < 0 or rel > t["seconds"]:
            return None
        d = t["seconds"]
        return rel / 0.6 if rel < 0.6 else (1.0 if rel < d - 1 else max(0.0, d - rel))

    # ---- một lô khung ----
    def frames(self, f0: int, f1: int):
        """Sinh các lô (bytes yuv420p) cho khung [f0, f1): chia theo cảnh để mỗi lô cùng nguồn ảnh."""
        torch = self.torch
        f = f0
        while f < f1:
            j = bisect.bisect_right(self.starts, f) - 1
            shot = self.shots[j]
            fade = shot["fadeInFrames"]
            in_fade = j > 0 and f - shot["startFrame"] < fade
            shot_end = self.starts[j + 1] if j + 1 < len(self.shots) else self.m["timeline"]["totalFrames"]
            end_of_run = min(f1, shot["startFrame"] + fade if in_fade else shot_end, f + BATCH)
            ons = [x - shot["startFrame"] for x in range(f, end_of_run)]
            rgb = self._camera(shot, ons)
            if in_fade:
                prev = self.shots[j - 1]
                old = self._camera(prev, [x - prev["startFrame"] for x in range(f, end_of_run)])
                p = torch.tensor([on / fade for on in ons], device=self.dev, dtype=torch.float32).view(-1, 1, 1, 1)
                rgb = self._mix_transition(shot.get("transition", "fade"), old, rgb, p)
            y, cb, cr = self._grade(rgb)
            planes = (y, cb, cr)
            for b, x in enumerate(range(f, end_of_run)):
                idx = self._subtitle_at(x)
                if idx is not None:
                    layer, overlay = self._layer(idx), self.overlays[idx]
                    sung = bisect.bisect_right(overlay.word_frames, x)
                    yuv = torch.where((layer.word_index < sung).unsqueeze(0), layer.yuv_yellow, layer.yuv_white)
                    self._blend(planes, b, yuv, layer.alpha, layer.x, layer.y)
                a = self._title_alpha(x)
                if a is not None:
                    t = self.title
                    self._blend(planes, b, t["yuv"], t["alpha"] * a, t["x"], t["y"])
            F = torch.nn.functional
            u = F.avg_pool2d(cb.unsqueeze(1), 2).squeeze(1)
            v = F.avg_pool2d(cr.unsqueeze(1), 2).squeeze(1)
            packed = torch.cat([y.round().clamp(0, 255).flatten(1), u.round().clamp(0, 255).flatten(1), v.round().clamp(0, 255).flatten(1)], dim=1).to(torch.uint8)
            yield packed.cpu().numpy().tobytes(), len(ons)
            f = end_of_run


# ───────────────────────── Mã hoá ─────────────────────────


def encoder_args(manifest: dict, ffmpeg: str, encoder: str, out: str) -> list:
    w, h, fps = manifest["w"], manifest["h"], manifest["fps"]
    bps = manifest["videoBitrate"]
    src = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", f"{w}x{h}", "-r", str(fps), "-i", "pipe:0"]
    if encoder == "h264_nvenc":
        codec = ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-b:v", str(bps), "-maxrate", str(int(bps * 1.4)), "-bufsize", str(bps * 2), "-g", str(fps * 2), "-bf", "2"]
    else:
        codec = ["-c:v", "libx264", "-preset", "veryfast", "-b:v", str(bps), "-maxrate", str(int(bps * 1.4)), "-bufsize", str(bps * 2), "-g", str(fps * 2)]
    return src + codec + ["-pix_fmt", "yuv420p", out]


def render_range(manifest: dict, base: str, dev: str, mode: str, f0: int, f1: int, ffmpeg: str, encoder: str, out: str, stats: dict, torch) -> None:
    """Dựng khung [f0, f1) trên thiết bị `dev` và đẩy vào 1 tiến trình ffmpeg (luồng ghi riêng để GPU không chờ pipe)."""
    renderer = Renderer(manifest, base, torch, dev, mode)
    proc = subprocess.Popen(encoder_args(manifest, ffmpeg, encoder, out), stdin=subprocess.PIPE, stderr=open(out + ".log", "wb"))
    q: queue.Queue = queue.Queue(maxsize=QUEUE_DEPTH)

    def writer():
        while True:
            chunk = q.get()
            if chunk is None:
                break
            try:
                proc.stdin.write(chunk)
            except BrokenPipeError:
                break
        proc.stdin.close()

    t = threading.Thread(target=writer, daemon=True)
    t.start()
    t0, done = time.time(), 0
    for data, count in renderer.frames(f0, f1):
        q.put(data)
        done += count
        if done % 600 < count:
            log(f"MTS_RENDER dev={dev} frames={done}/{f1 - f0} fps={done / (time.time() - t0):.1f}")
    q.put(None)
    t.join()
    code = proc.wait()
    stats[dev] = {"frames": done, "wall_s": round(time.time() - t0, 1), "fps": round(done / max(time.time() - t0, 1e-6), 1), "rc": code}
    if code != 0:
        raise RuntimeError(f"ffmpeg lỗi rc={code}: {open(out + '.log', errors='replace').read()[-600:]}")


def split_frames(manifest: dict, parts: int) -> list:
    """Chia khung thành `parts` đoạn, cắt ở đầu nhóm crossfade (không có hoà trộn ngang qua chỗ cắt)."""
    total = manifest["timeline"]["totalFrames"]
    cuts = [0]
    cut_ok = [s["startFrame"] for s in manifest["timeline"]["shots"] if s["fadeInFrames"] == 0 and s["startFrame"] > 0]
    for k in range(1, parts):
        target = total * k / parts
        cuts.append(min(cut_ok, key=lambda s: abs(s - target)) if cut_ok else int(target))
    cuts.append(total)
    return [(a, b) for a, b in zip(cuts, cuts[1:]) if b > a]


def run_render(manifest: dict, base: str, out: str, devices: list, mode: str, ffmpeg: str, encoder: str, torch) -> dict:
    ranges = split_frames(manifest, len(devices))
    devices = devices[: len(ranges)]
    stats: dict = {}
    errors: list = []
    parts = [f"{out}.part{i}.mp4" for i in range(len(ranges))]

    def job(i):
        try:
            render_range(manifest, base, devices[i], mode, ranges[i][0], ranges[i][1], ffmpeg, encoder, parts[i], stats, torch)
        except Exception as e:  # noqa: BLE001
            errors.append(f"{devices[i]}: {type(e).__name__}: {e}")

    t0 = time.time()
    threads = [threading.Thread(target=job, args=(i,)) for i in range(len(ranges))]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    if errors:
        raise RuntimeError("; ".join(errors))
    wall = time.time() - t0
    listing = out + ".parts.txt"
    open(listing, "w").write("".join(f"file '{p}'\n" for p in parts))
    mux = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", listing, "-i", os.path.join(base, manifest["audio"]), "-map", "0:v", "-map", "1:a", "-c", "copy", "-shortest", "-movflags", "+faststart", out]
    subprocess.run(mux, check=True)
    for p in parts + [listing]:
        os.remove(p)
    total = manifest["timeline"]["totalFrames"]
    return {"devices": devices, "ranges": ranges, "wall_s": round(wall, 1), "fps": round(total / wall, 1), "per_device": stats, "bytes": os.path.getsize(out)}


# ───────────────────────── Môi trường kernel / máy ─────────────────────────


def setup_ffmpeg() -> str:
    exe = os.path.join(FFMPEG_DIR, "ffmpeg")
    if os.path.exists(exe):
        return exe
    import tarfile as tf

    os.makedirs(FFMPEG_DIR, exist_ok=True)
    archive = "/tmp/ffmpeg.tar.xz"
    urllib.request.urlretrieve(FFMPEG_URL, archive)
    with tf.open(archive) as t:
        for m in t.getmembers():
            if m.name.endswith("/bin/ffmpeg"):
                m.name = "ffmpeg"
                t.extract(m, FFMPEG_DIR)
    os.chmod(exe, 0o755)
    return exe


def nvenc_works(ffmpeg: str) -> bool:
    p = subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=256x144:d=0.2:r=30", "-c:v", "h264_nvenc", "-f", "null", "-"], capture_output=True)
    return p.returncode == 0


def prepare_inputs(base: str) -> None:
    images = os.path.join(base, "images")
    if not os.path.isdir(images):
        os.makedirs(images)
        with tarfile.open(os.path.join(base, "images.tar")) as t:
            t.extractall(images)


def load_subtitles(base: str) -> None:
    """subtitles.py đi theo dataset (kernels/push chỉ gửi run.py); chạy --local thì nằm cạnh manifest.json."""
    global subtitles
    sys.path.insert(0, base)
    import subtitles as module

    subtitles = module


# ───────────────────────── --selftest (không cần GPU/Kaggle) ─────────────────────────

# fps=10 để video ngắn (4 s, task-7-brief.md) mà vẫn đủ khung cho dip_black mượt; khung giữa (n=20) đúng tâm
# chuyển cảnh: startFrame shot1 (=10) + fadeInFrames/2 (=10) = 20 — chỗ dip_black đen nhất (p=0.5).
SELFTEST_FPS = 10
SELFTEST_NOMINAL_FRAMES = 10
SELFTEST_FADE_FRAMES = 20
SELFTEST_TOTAL_FRAMES = 40


def _selftest_manifest() -> dict:
    start1 = SELFTEST_NOMINAL_FRAMES
    shot = lambda index, image, start, frames, fade_in: {  # noqa: E731
        "index": index, "image": image, "motion": "in", "frame": None, "startFrame": start,
        "frames": frames, "fadeInFrames": fade_in, "zoom": 0.0, "transition": "dip_black",
    }
    return {
        "w": 64, "h": 36, "fps": SELFTEST_FPS, "upscale": 1, "logoCrop": 1, "sharpen": False, "vignette": False,
        "font": "font.ttf", "audio": "mix.m4a", "videoBitrate": 400_000,
        "subtitle": {"fontSize": 24, "marginV": 10}, "cues": [], "titleCard": None,
        "timeline": {
            "totalFrames": SELFTEST_TOTAL_FRAMES,
            "shots": [
                shot(0, 0, 0, start1 + SELFTEST_FADE_FRAMES, 0),
                shot(1, 1, start1, SELFTEST_TOTAL_FRAMES - start1, SELFTEST_FADE_FRAMES),
            ],
        },
    }


def middle_frame_luma(ffmpeg: str, video: str, frame_index: int) -> Optional[float]:
    """YAVG (độ sáng trung bình, thang 0-255) của đúng 1 khung — `signalstats` chỉ gắn metadata vào khung,
    phải qua `metadata=print` mới in ra log ffmpeg để đọc lại được."""
    p = subprocess.run(
        [ffmpeg, "-hide_banner", "-i", video, "-vf", f"select='eq(n,{frame_index})',signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    m = re.search(r"YAVG=([\d.]+)", p.stderr)
    return float(m.group(1)) if m else None


def selftest() -> None:
    """`--selftest`: dựng thử 2 ảnh sinh ra (đỏ/xanh) nối bằng 1 chuyển cảnh `dip_black`, CPU/libx264 (không cần
    GPU/Kaggle) — kiểm khung giữa video (đúng tâm chuyển cảnh) gần đen, mean luma < 20 (task-7-brief.md)."""
    import torch

    with tempfile.TemporaryDirectory() as tmp:
        images_dir = os.path.join(tmp, "images")
        os.makedirs(images_dir)
        Image.new("RGB", (64, 36), (200, 60, 60)).save(os.path.join(images_dir, "img-0.jpg"))
        Image.new("RGB", (64, 36), (60, 60, 200)).save(os.path.join(images_dir, "img-1.jpg"))
        repo_root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
        shutil.copyfile(os.path.join(repo_root, "pipeline", "fonts", "BeVietnamPro-Bold.ttf"), os.path.join(tmp, "font.ttf"))
        shutil.copyfile(os.path.join(os.path.dirname(os.path.abspath(__file__)), "subtitles.py"), os.path.join(tmp, "subtitles.py"))
        out = os.path.join(tmp, "video.mp4")
        ffmpeg = os.environ.get("FFMPEG", "ffmpeg")
        audio_seconds = SELFTEST_TOTAL_FRAMES / SELFTEST_FPS
        # `run_render` luôn ghép 1 track tiếng (`manifest["audio"]`, "-map 1:a") — tạo track im lặng cho đủ cú pháp mux.
        subprocess.run(
            [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono",
             "-t", str(audio_seconds), "-c:a", "aac", os.path.join(tmp, "mix.m4a")],
            check=True,
        )
        load_subtitles(tmp)
        run_render(_selftest_manifest(), tmp, out, ["cpu"], "bicubic", ffmpeg, "libx264", torch)
        middle = SELFTEST_TOTAL_FRAMES // 2
        luma = middle_frame_luma(ffmpeg, out, middle)
        log(f"MTS_SELFTEST middle_frame={middle} luma={luma}")
        if luma is None or luma >= 20:
            die("MTS_SELFTEST_FAIL", f"khung giữa chưa đủ đen (luma={luma})", 6)
        log("MTS_SELFTEST ok")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--local", help="thư mục có manifest.json (chạy thử trên máy: CPU/MPS, libx264)")
    ap.add_argument("--out", default=None)
    ap.add_argument("--device", default=None)
    ap.add_argument("--mode", default="bicubic")
    ap.add_argument("--gpus", type=int, default=0, help="số GPU dùng (0 = tất cả)")
    ap.add_argument("--selftest", action="store_true", help="dựng thử 2 ảnh + 1 dip_black trên CPU, không cần Kaggle/GPU")
    args = ap.parse_args()

    if args.selftest:
        selftest()
        return

    import torch

    manifest: dict = {}
    if args.local:
        base = args.local
        out = args.out or os.path.join(base, "video.mp4")
        ffmpeg = os.environ.get("FFMPEG", "ffmpeg")
        dev = args.device or "cpu"
        devices, encoder = [dev], "libx264"
    else:
        found = glob.glob("/kaggle/input/**/manifest.json", recursive=True)
        if not found:
            die("MTS_NO_INPUT", "thiếu manifest.json trong /kaggle/input", 4)
        base = os.path.dirname(found[0])
        manifest = json.load(open(found[0], encoding="utf-8"))
        out = os.path.join(WORK, "video.mp4")
        if not torch.cuda.is_available():
            die("MTS_NO_GPU", "kernel chạy không có accelerator", 3)
        ffmpeg = setup_ffmpeg()
        if not nvenc_works(ffmpeg):
            die("MTS_NO_NVENC", "ffmpeg không mã hoá được bằng h264_nvenc", 5)
        count = torch.cuda.device_count()
        devices = [f"cuda:{i}" for i in range(min(count, args.gpus or manifest.get("gpus") or count))]
        encoder = "h264_nvenc"
    manifest = manifest or json.load(open(os.path.join(base, "manifest.json"), encoding="utf-8"))
    prepare_inputs(base)
    load_subtitles(base)
    log(f"MTS_RENDER start frames={manifest['timeline']['totalFrames']} devices={devices} encoder={encoder} torch={torch.__version__}")
    t0 = time.time()
    result = run_render(manifest, base, out, devices, args.mode, ffmpeg, encoder, torch)
    result["encoder"], result["torch"], result["total_s"] = encoder, torch.__version__, round(time.time() - t0, 1)
    if not args.local:
        result["gpu_names"] = [torch.cuda.get_device_name(i) for i in range(torch.cuda.device_count())]
        with open(os.path.join(WORK, "results.json"), "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)
    log("MTS_RENDER done " + json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    # clean-scan-allow: file-length — kernel Kaggle chỉ nhận MỘT file script (kernels/push gửi text), không tách
    # module được, kể cả khi vượt ngưỡng 400 dòng (Task 7 thêm dip_black + --selftest).
    main()
