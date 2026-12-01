"""Phụ đề karaoke cho kernel dựng video (run.py): layout giống libass, vẽ bằng PIL. Nằm trong dataset cạnh manifest.json
(kernels/push chỉ gửi MỘT file script nên phần này đi theo dataset, như tts_vieneu.py của kernel TTS)."""
import math

import numpy as np
from PIL import Image, ImageDraw

# Be Vietnam Pro Bold: libass co chữ sao cho (winAscent + winDescent) = cỡ chữ ASS (đo: ref ffmpeg `ass`).
FONT_UPEM, FONT_WIN_ASCENT, FONT_WIN_DESCENT = 1000, 1261, 265
# Phụ đề ASS của toAss: viền 5, bóng 2, bóng alpha 0x96, lề ngang 70; chữ chưa đọc trắng, đã đọc vàng (karaoke).
OUTLINE, SHADOW, SHADOW_ALPHA, MARGIN_H, PAD = 5, 2, (255 - 0x96), 70, 14
WHITE, YELLOW = (255, 255, 255), (0xFF, 0xD2, 0x3F)


def libass_em(font_size: float) -> float:
    return font_size * FONT_UPEM / (FONT_WIN_ASCENT + FONT_WIN_DESCENT)


def wrap_lines(font, words: list, limit: float) -> list:
    """Chia câu thành các dòng ≤ limit px: số dòng tối thiểu (tham lam), rồi cân dòng sao cho dòng dài nhất ngắn nhất (libass 'smart wrap')."""
    n = len(words)
    width = lambda a, b: font.getlength(" ".join(words[a:b]))  # noqa: E731
    lines, start = 0, 0
    while start < n:
        end = start + 1
        while end < n and width(start, end + 1) <= limit:
            end += 1
        lines += 1
        start = end
    if lines == 1:
        return [list(range(0, n))]
    inf = float("inf")
    best = [[inf] * (n + 1) for _ in range(lines + 1)]
    cut = [[0] * (n + 1) for _ in range(lines + 1)]
    best[0][0] = 0.0
    for k in range(1, lines + 1):
        for e in range(k, n + 1):
            for s in range(k - 1, e):
                w = width(s, e)
                cost = max(best[k - 1][s], w) if w <= limit or e - s == 1 else inf
                if cost < best[k][e]:
                    best[k][e], cut[k][e] = cost, s
    out, e = [], n
    for k in range(lines, 0, -1):
        s = cut[k][e]
        out.append(list(range(s, e)))
        e = s
    return out[::-1]


class SubtitleLayer:
    """Một câu phụ đề đã vẽ sẵn: alpha dùng chung, màu trắng/vàng (đã đổi sang YUV), bản đồ chỉ số chữ theo điểm ảnh."""

    def __init__(self, x, y, alpha, yuv_white, yuv_yellow, word_index):
        self.x, self.y, self.alpha, self.yuv_white, self.yuv_yellow, self.word_index = x, y, alpha, yuv_white, yuv_yellow, word_index


def rgb_to_yuv_codes(rgb):
    """RGB 0..1 (…,3,h,w) → (Y, Cb, Cr) mã 0..255, BT.601 dải hẹp — đúng ma trận swscale dùng khi ffmpeg đổi RGB → yuv420p."""
    r, g, b = rgb[..., 0, :, :], rgb[..., 1, :, :], rgb[..., 2, :, :]
    y = 0.299 * r + 0.587 * g + 0.114 * b
    return 16 + 219 * y, 128 + 224 * (b - y) / 1.772, 128 + 224 * (r - y) / 1.402


def draw_cue(font, words: list, width: int, height: int, font_size: float, margin_v: int, torch, dev) -> SubtitleLayer:
    lines = wrap_lines(font, words, width - 2 * MARGIN_H)
    asc = font_size * FONT_WIN_ASCENT / (FONT_WIN_ASCENT + FONT_WIN_DESCENT)
    desc = font_size - asc
    texts = [" ".join(words[i] for i in line) for line in lines]
    widths = [font.getlength(t) for t in texts]
    last_baseline = height - margin_v - desc
    baselines = [last_baseline - (len(lines) - 1 - k) * font_size for k in range(len(lines))]
    pad = OUTLINE + SHADOW + PAD
    x0 = max(0, int(width / 2 - max(widths) / 2 - pad))
    x1 = min(width, int(width / 2 + max(widths) / 2 + pad) + 1)
    y0 = max(0, int(baselines[0] - asc - pad))
    y1 = min(height, int(baselines[-1] + desc + pad) + 1)
    w, h = x1 - x0, y1 - y0
    shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    outline = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    white = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    yellow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    index = np.full((h, w), 32767, dtype=np.int16)
    sd, od, wd, yd = (ImageDraw.Draw(i) for i in (shadow, outline, white, yellow))
    for line, text, line_w, base in zip(lines, texts, widths, baselines):
        lx = width / 2 - line_w / 2 - x0
        ly = base - y0
        sd.text((lx + SHADOW, ly + SHADOW), text, font=font, anchor="ls", fill=(0, 0, 0, SHADOW_ALPHA), stroke_width=OUTLINE, stroke_fill=(0, 0, 0, SHADOW_ALPHA))
        od.text((lx, ly), text, font=font, anchor="ls", fill=(0, 0, 0, 255), stroke_width=OUTLINE, stroke_fill=(0, 0, 0, 255))
        wd.text((lx, ly), text, font=font, anchor="ls", fill=WHITE + (255,))
        yd.text((lx, ly), text, font=font, anchor="ls", fill=YELLOW + (255,))
        # Mỗi chữ chiếm dải cột từ giữa khoảng trắng trước nó tới giữa khoảng trắng sau nó; dải hàng của dòng chạy tới nửa đường sang dòng kề.
        k_line = lines.index(line)
        row_a = 0 if k_line == 0 else max(0, int((baselines[k_line - 1] + base) / 2 - y0))
        row_b = h if k_line == len(lines) - 1 else min(h, int((base + baselines[k_line + 1]) / 2 - y0))
        gap = font.getlength(" ")
        starts = [lx + font.getlength(" ".join(words[i] for i in line[:k]) + " ") if k else lx for k in range(len(line))]
        edges = [0.0] + [starts[k] - gap / 2 for k in range(1, len(line))] + [float(w)]
        for k, word_i in enumerate(line):
            index[row_a:row_b, max(0, int(edges[k])) : max(0, int(edges[k + 1]))] = word_i
    base = Image.alpha_composite(Image.alpha_composite(shadow, outline), white)
    base_y = Image.alpha_composite(Image.alpha_composite(shadow, outline), yellow)
    alpha = torch.from_numpy(np.asarray(base)[..., 3].copy()).to(dev).float().div_(255).unsqueeze(0)
    to_yuv = lambda im: torch.stack(rgb_to_yuv_codes(torch.from_numpy(np.asarray(im)[..., :3].copy()).to(dev).float().div_(255).permute(2, 0, 1)))  # noqa: E731
    return SubtitleLayer(x0, y0, alpha, to_yuv(base), to_yuv(base_y), torch.from_numpy(index).to(dev))


class Overlay:
    """Câu phụ đề + mốc khung: hiện ở [first, last), chữ thứ k chuyển vàng từ khung word_frames[k]."""

    def __init__(self, first: int, last: int, word_frames: list, words: list):
        self.first, self.last, self.word_frames, self.words = first, last, word_frames, words


def cs_to_frame(cs: float, fps: int) -> int:
    return math.ceil(cs / 100 * fps - 1e-6)


def build_overlays(cues: list, fps: int) -> list:
    out = []
    for cue in cues:
        start_cs = round(cue["start"] * 100)
        end_cs = round(cue["end"] * 100)
        word_frames, acc = [], start_cs
        for _, cs in cue["words"]:
            word_frames.append(cs_to_frame(acc, fps))
            acc += cs
        out.append(Overlay(cs_to_frame(start_cs, fps), cs_to_frame(end_cs, fps), word_frames, [w for w, _ in cue["words"]]))
    return out


