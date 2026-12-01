# Kernel Kaggle đo (P0 kế hoạch GPU): phần cứng, VieNeu cuda/cpu RTF, ffmpeg BtbN NVENC + ass, fps lọc cuối, fps torch grid_sample.
# Dataset đính kèm chứa: BeVietnamPro-Bold.ttf. Mỗi mục tự bắt lỗi và ghi vào results.json (ghi lại sau từng mục).
import glob, json, os, shutil, subprocess, sys, tarfile, time, urllib.request

WORK = "/kaggle/working"
RESULTS = os.path.join(WORK, "results.json")
FFMPEG_URL = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-n8.1-latest-linux64-gpl-8.1.tar.xz"  # BtbN ghim nhánh n8.1 (n7.1 đã bị gỡ khỏi bản "latest")
VIENEU_PIN = "vieneu==3.8.5"  # đúng bản .github/actions/setup-vieneu
TTS_CHARS = 4000
CHUNK_CHARS = 220
VOICE = "Đức Trí"
W, H, FPS_OUT = 1920, 1080, 30
FRAMES = 3000
BATCH = 32
GRID_BATCHES = 8

results: dict = {}


def only_sections() -> set:
    """Dataset có sections.txt (mỗi dòng một tên mục) thì chỉ chạy các mục đó — đo lại một phần khỏi đốt GPU."""
    for f in glob.glob("/kaggle/input/**/sections.txt", recursive=True):
        return {l.strip() for l in open(f, encoding="utf-8") if l.strip()}
    return set()


ONLY = only_sections()


def save() -> None:
    with open(RESULTS, "w", encoding="utf-8") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print(json.dumps(results, ensure_ascii=False)[-1500:], flush=True)


def sh(cmd: str, timeout: int = 900) -> str:
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=timeout)
    return (p.stdout + p.stderr).strip()


def section(name):
    def wrap(fn):
        if ONLY and name not in ONLY:
            return fn
        t0 = time.time()
        try:
            results[name] = fn()
        except Exception as e:  # noqa: BLE001 — một mục lỗi không chặn các mục sau
            results[name] = {"error": f"{type(e).__name__}: {e}"[:600]}
        results.setdefault("_seconds", {})[name] = round(time.time() - t0, 1)
        save()
        return fn
    return wrap


@section("hardware")
def hardware():
    mem = next(l for l in open("/proc/meminfo") if l.startswith("MemTotal")).split()[1]
    return {
        "nvidia_smi": sh("nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader"),
        "nvidia_smi_full": sh("nvidia-smi | head -15"),
        "nproc": int(sh("nproc")),
        "ram_gb": round(int(mem) / 1048576, 1),
        "python": sys.version.split()[0],
        "torch": sh("python -c 'import torch;print(torch.__version__, torch.version.cuda)'"),
    }


TEXT = (
    "Ngày xưa, ở một làng nhỏ bên bờ sông, có một người đàn ông tên là Thành sống cùng mẹ già trong căn nhà lá đơn sơ. "
    "Mỗi sáng sớm, anh dậy từ lúc trời còn tối để ra đồng, chiều muộn mới trở về với đôi bàn tay chai sạn. "
    "Dù cuộc sống vất vả, anh chưa bao giờ than phiền, vì anh tin rằng chỉ cần chăm chỉ thì ngày mai sẽ tốt đẹp hơn. "
    "Một hôm, có người lạ mặt đến làng, hỏi mua mảnh đất ven sông với giá rất cao. Cả làng xôn xao bàn tán. "
    "Thành suy nghĩ suốt đêm, nhìn mẹ ngủ yên bên ngọn đèn dầu leo lét, lòng anh rối bời. "
)


def make_text() -> str:
    out = ""
    while len(out) < TTS_CHARS:
        out += TEXT
    return out[:TTS_CHARS]


def chunks(text: str) -> list:
    import re
    out, cur = [], ""
    for s in re.split(r"(?<=[.!?…])\s+", text.strip()):
        if cur and len(cur) + 1 + len(s) > CHUNK_CHARS:
            out.append(cur)
            cur = s
        else:
            cur = f"{cur} {s}".strip()
    if cur:
        out.append(cur)
    return out


def tts_rtf(device: str) -> dict:
    import numpy as np
    from vieneu import Vieneu
    t0 = time.time()
    tts = Vieneu(device=device)
    load_s = time.time() - t0
    presets = list(tts.list_preset_voices())
    voice = next((vid for label, vid in presets if label.replace("⭐", "").strip().split(" — ")[0] == VOICE), presets[0][1])
    parts = chunks(make_text())
    infer(tts, parts[0], voice)  # khởi động (warm-up) không tính
    t1 = time.time()
    audio_s = 0.0
    for c in parts:
        a = np.asarray(infer(tts, c, voice), dtype=np.float32)
        audio_s += len(a) / 48000
    wall = time.time() - t1
    return {"device": device, "chars": TTS_CHARS, "chunks": len(parts), "load_s": round(load_s, 1), "wall_s": round(wall, 1), "audio_s": round(audio_s, 1), "rtf_x": round(audio_s / wall, 2)}


def infer(tts, chunk, voice):
    return tts.infer(chunk, voice=voice, temperature=0.6, repetition_penalty=1.3)


@section("vieneu_install")
def vieneu_install():
    return {"pip": sh(f"pip install -q {VIENEU_PIN} 2>&1 | tail -5", 1200)}


@section("tts_cuda")
def tts_cuda():
    try:
        return tts_rtf("cuda")
    except Exception as first:  # noqa: BLE001 — bản CPU (ONNX) có thể thiếu runtime GPU: thử thêm onnxruntime-gpu rồi đo lại
        sh("pip install -q onnxruntime-gpu 2>&1 | tail -3", 900)
        res = tts_rtf("cuda")
        res["first_error"] = f"{type(first).__name__}: {first}"[:300]
        return res


@section("tts_cpu")
def tts_cpu():
    return tts_rtf("cpu")


FFMPEG = "/tmp/ffmpeg/ffmpeg"


@section("ffmpeg_setup")
def ffmpeg_setup():
    archive = "/tmp/ffmpeg.tar.xz"
    urllib.request.urlretrieve(FFMPEG_URL, archive)
    os.makedirs("/tmp/ffmpeg", exist_ok=True)
    with tarfile.open(archive) as t:
        for m in t.getmembers():
            if m.name.endswith("/bin/ffmpeg"):
                m.name = "ffmpeg"
                t.extract(m, "/tmp/ffmpeg")
    os.chmod(FFMPEG, 0o755)
    enc = sh(f"{FFMPEG} -hide_banner -encoders | grep -E 'nvenc|libx264'")
    flt = sh(f"{FFMPEG} -hide_banner -filters | grep -E ' (ass|eq|vignette) '")
    return {"url": FFMPEG_URL, "version": sh(f"{FFMPEG} -version | head -1"), "encoders": enc, "filters": flt, "has_h264_nvenc": "h264_nvenc" in enc, "has_ass": " ass " in flt}


def write_ass(path: str) -> None:
    lines = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "", "[V4+ Styles]",
             "Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding",
             "Style: Default,Be Vietnam Pro,56,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,3,1,2,60,60,60,1", "",
             "[Events]", "Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text"]
    for i in range(0, 100, 3):
        lines.append(f"Dialogue: 0,0:{i // 60:02d}:{i % 60:02d}.00,0:{(i + 3) // 60:02d}:{(i + 3) % 60:02d}.00,Default,,0,0,0,,Phụ đề thử số {i // 3} — tiếng Việt có dấu")
    open(path, "w", encoding="utf-8").write("\n".join(lines))


def encode_fps(codec_args: list, vf: str) -> dict:
    import numpy as np
    rng = np.random.default_rng(1)
    base = (rng.integers(0, 255, (H // 8, W // 8, 3), dtype=np.uint8)).repeat(8, 0).repeat(8, 1)  # ảnh khối, nén nhẹ vừa phải
    frames = [np.ascontiguousarray(np.roll(base, i * 7, axis=1)).tobytes() for i in range(8)]
    cmd = [FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS_OUT), "-i", "-",
           "-vf", vf, *codec_args, "-f", "mp4", "/tmp/spike-out.mp4"]
    t0 = time.time()
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    for i in range(FRAMES):
        p.stdin.write(frames[i % 8])
    p.stdin.close()
    err = p.stderr.read().decode()[-400:]
    p.wait()
    wall = time.time() - t0
    size = os.path.getsize("/tmp/spike-out.mp4") if os.path.exists("/tmp/spike-out.mp4") else 0
    return {"frames": FRAMES, "wall_s": round(wall, 1), "fps": round(FRAMES / wall, 1), "rc": p.returncode, "mb": round(size / 1e6, 1), "stderr": err}


def encode_null() -> dict:
    import numpy as np
    frame = np.zeros((H, W, 3), dtype=np.uint8).tobytes()
    cmd = [FFMPEG, "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS_OUT), "-i", "-", "-f", "null", "-"]
    t0 = time.time()
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for _ in range(FRAMES):
        p.stdin.write(frame)
    p.stdin.close()
    p.wait()
    wall = time.time() - t0
    return {"fps": round(FRAMES / wall, 1), "wall_s": round(wall, 1)}


@section("encode")
def encode():
    fonts = "/tmp/fonts"
    os.makedirs(fonts, exist_ok=True)
    src = next(iter(glob.glob("/kaggle/input/*")), None)
    if src:
        for f in glob.glob(os.path.join(src, "**", "*.ttf"), recursive=True):
            shutil.copy(f, fonts)
    write_ass("/tmp/spike.ass")
    grade = f"eq=contrast=1.05:saturation=1.08,vignette=PI/6,ass=/tmp/spike.ass:fontsdir={fonts},format=yuv420p"
    nvenc_fmt = grade  # NVENC nhận yuv420p
    out = {}
    out["feed_only_null"] = encode_null()
    out["nvenc_filters"] = encode_fps(["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-b:v", "5M", "-maxrate", "8M"], nvenc_fmt)
    out["libx264_filters"] = encode_fps(["-c:v", "libx264", "-preset", "veryfast", "-crf", "23"], grade)
    out["nvenc_nofilter"] = encode_fps(["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-b:v", "5M"], "format=yuv420p")
    return out


@section("grid_sample")
def grid_sample():
    import torch
    import torch.nn.functional as F
    dev = "cuda"
    out = {}
    for dtype in (torch.float32, torch.float16):
        src = torch.rand(1, 3, 2 * H, 2 * W, device=dev, dtype=dtype).expand(BATCH, -1, -1, -1)
        theta = torch.zeros(BATCH, 2, 3, device=dev, dtype=dtype)
        scale = torch.linspace(0.94, 1.0, BATCH, device=dev, dtype=dtype)
        theta[:, 0, 0] = scale
        theta[:, 1, 1] = scale
        grid = F.affine_grid(theta, (BATCH, 3, H, W), align_corners=False)

        def step(readback: bool):
            y = F.grid_sample(src, grid, mode="bicubic", padding_mode="border", align_corners=False)
            y = (y.clamp(0, 1) * 255).to(torch.uint8)
            if readback:
                y = y.permute(0, 2, 3, 1).contiguous().cpu()
            return y

        res = {}
        for rb in (False, True):
            step(rb)
            torch.cuda.synchronize()
            t0 = time.time()
            for _ in range(GRID_BATCHES):
                step(rb)
            torch.cuda.synchronize()
            res["with_readback" if rb else "gpu_only"] = round(BATCH * GRID_BATCHES / (time.time() - t0), 1)
        out[str(dtype).replace("torch.", "") + "_fps"] = res
    return out


results["finished"] = True
save()
