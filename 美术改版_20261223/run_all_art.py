# -*- coding: utf-8 -*-
"""
道途牌录 v1.5.0 全量美术改版一键生图 + 本机后处理管线（可断点续跑）
阶段 1：场景 14 张 -> 04_M0原型/assets/<name>.webp
阶段 2：全身立绘 50 张 (RGBA 透明底) -> 04_M0原型/assets/sprites/<name>.webp
阶段 3：卡图 366 张 -> 04_M0原型/assets/cards/<name>.webp
"""
import collections
import json
import os
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
ASSETS = PROJECT / "04_M0原型" / "assets"
RAW = HERE / "_raw"
WS_DIR = Path(r"C:\Users\10709\Desktop\AI\工作站调用")
GEN_DIR = WS_DIR / "生图"
WS_PS1 = WS_DIR / "ws.ps1"

sys.path.insert(0, str(GEN_DIR))
import gen_qwen21 as gq  # noqa: E402

BOSS_IDS = {"enemy-act1_fallen_sword", "enemy-act2_beast_king", "enemy-act3_dao_incarnate"}


def check_ws_idle():
    out = subprocess.check_output(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(WS_PS1), "-Action", "status"],
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    print(out.strip(), flush=True)
    if "BUSY_WARNING" in out:
        print("[!] 检测到工作站 BUSY_WARNING，按规则立即中止以免抢占他人任务。", flush=True)
        sys.exit(2)


def cutout_opaque_bg(img: Image.Image, tol: float = 38.0) -> Image.Image:
    """仅当四角完全不透明时启用：从边框四向 flood-fill 去除纯色背景并做 1px 软羽化。"""
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    if any(c[3] < 30 for c in corners):
        return rgba
    if not all(c[3] > 200 for c in corners):
        return rgba

    ar = sum(c[0] for c in corners) / 4.0
    ag = sum(c[1] for c in corners) / 4.0
    ab = sum(c[2] for c in corners) / 4.0
    tol2 = tol * tol
    soft2 = (tol + 16.0) ** 2

    def dist2(r, g, b):
        return (r - ar) ** 2 + (g - ag) ** 2 + (b - ab) ** 2

    visited = bytearray(w * h)
    bg_mask = bytearray(w * h)
    q = collections.deque()

    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(1, h - 1):
        q.append((0, y))
        q.append((w - 1, y))

    while q:
        x, y = q.popleft()
        idx = y * w + x
        if visited[idx]:
            continue
        visited[idx] = 1
        r, g, b, a = px[x, y]
        if a < 128 or dist2(r, g, b) <= tol2:
            bg_mask[idx] = 1
            px[x, y] = (r, g, b, 0)
            if x > 0:
                q.append((x - 1, y))
            if x + 1 < w:
                q.append((x + 1, y))
            if y > 0:
                q.append((x, y - 1))
            if y + 1 < h:
                q.append((x, y + 1))

    # 1px 软边缘羽化，避免抠图毛边
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            idx = y * w + x
            if bg_mask[idx]:
                continue
            if bg_mask[idx - 1] or bg_mask[idx + 1] or bg_mask[idx - w] or bg_mask[idx + w]:
                r, g, b, a = px[x, y]
                d2 = dist2(r, g, b)
                if d2 < soft2:
                    factor = max(0.0, min(1.0, (d2 - tol2) / max(1.0, soft2 - tol2)))
                    px[x, y] = (r, g, b, int(a * factor))
    return rgba


def postprocess_scene(raw_path: Path, out_path: Path, name: str):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(raw_path) as im:
        rgb = im.convert("RGB")
        target = (900, 1614) if name.startswith("map-") else (1600, 892)
        quality = 82 if name.startswith("map-") else 84
        rgb = rgb.resize(target, Image.Resampling.LANCZOS)
        rgb.save(out_path, "WEBP", quality=quality, method=5)


def postprocess_sprite(raw_path: Path, out_path: Path, name: str):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(raw_path) as im:
        rgba = cutout_opaque_bg(im)
        alpha = rgba.getchannel("A")
        bbox = alpha.point(lambda p: 255 if p > 12 else 0).getbbox()
        if bbox:
            pad = 8
            x0 = max(0, bbox[0] - pad)
            y0 = max(0, bbox[1] - pad)
            x1 = min(rgba.width, bbox[2] + pad)
            y1 = min(rgba.height, bbox[3] + pad)
            rgba = rgba.crop((x0, y0, x1, y1))
        target_h = 580 if name in BOSS_IDS else 512
        max_w = 540
        scale = min(target_h / max(1, rgba.height), max_w / max(1, rgba.width))
        nw = max(1, int(round(rgba.width * scale)))
        nh = max(1, int(round(rgba.height * scale)))
        rgba = rgba.resize((nw, nh), Image.Resampling.LANCZOS)
        rgba.save(out_path, "WEBP", quality=88, method=5)


def postprocess_card(raw_path: Path, out_path: Path, _name: str):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(raw_path) as im:
        rgb = im.convert("RGB").resize((320, 200), Image.Resampling.LANCZOS)
        rgb.save(out_path, "WEBP", quality=82, method=5)


def run_one(name: str, prompt: str, w: int, h: int, seed: int, raw_dir: Path, prefix: str) -> Path:
    raw_dir.mkdir(parents=True, exist_ok=True)
    existing = next((p for p in (raw_dir / f"{name}.png", raw_dir / f"{name}.webp") if p.exists() and p.stat().st_size > 200), None)
    if existing:
        return existing

    def attempt():
        res = gq.post("/prompt", {"prompt": gq.wf(prompt, w, h, seed, steps=40, cfg=1.0, prefix=prefix)})
        pid = res["prompt_id"]
        t0 = time.time()
        while True:
            hist = gq.get(f"/history/{pid}")
            if pid in hist:
                item = hist[pid]
                status = item.get("status", {})
                if status.get("status_str") == "error":
                    raise RuntimeError(f"ComfyUI error: {status}")
                imgs = []
                for out in item.get("outputs", {}).values():
                    imgs.extend(out.get("images", []))
                if not imgs:
                    raise RuntimeError("No image returned")
                return Path(gq.download_image(imgs[0], str(raw_dir), custom_name=name))
            if time.time() - t0 > 300:
                raise TimeoutError(f"timeout waiting {name}")
            time.sleep(1.5)

    try:
        return attempt()
    except Exception as e:
        print(f"  [retry] {name}: {e}", flush=True)
        time.sleep(3)
        return attempt()


def run_stage(stage_idx: int, label: str, tasks_file: Path, raw_dir: Path, out_dir: Path, post_fn, prefix: str):
    tasks = json.loads(tasks_file.read_text(encoding="utf-8"))
    total = len(tasks)
    print(f"=== Stage {stage_idx}/3: {label} ({total}) ===", flush=True)
    skipped = 0
    failed = []
    for i, it in enumerate(tasks, 1):
        name = it["name"]
        out_path = out_dir / f"{name}.webp"
        if out_path.exists() and out_path.stat().st_size > 100:
            skipped += 1
            continue
        t0 = time.time()
        try:
            raw_path = run_one(name, it["prompt"], int(it["w"]), int(it["h"]), int(it["seed"]), raw_dir, prefix)
            post_fn(raw_path, out_path, name)
            print(f"[Stage {stage_idx}/3 {i}/{total}] {name} -> ok ({time.time() - t0:.1f}s)", flush=True)
        except Exception as e:
            failed.append((name, str(e)))
            print(f"[Stage {stage_idx}/3 {i}/{total}] {name} -> FAIL: {e}", flush=True)
    print(f"=== Stage {stage_idx}/3 done: skipped={skipped}, failed={len(failed)} ===", flush=True)
    return failed


def main():
    check_ws_idle()
    if not gq.ensure_service_and_tunnel():
        print("[!] 无法连接或拉起工作站 ComfyUI。", flush=True)
        sys.exit(1)

    t_all = time.time()
    all_failed = []
    try:
        all_failed += run_stage(1, "scenes", HERE / "生图任务_场景.json", RAW / "scenes", ASSETS, postprocess_scene, "v150_scene")
        all_failed += run_stage(2, "sprites", HERE / "生图任务_全身立绘.json", RAW / "sprites", ASSETS / "sprites", postprocess_sprite, "v150_sprite")
        all_failed += run_stage(3, "cards", HERE / "生图任务_卡图.json", RAW / "cards", ASSETS / "cards", postprocess_card, "v150_card")
    finally:
        print("[cleanup] 正在关闭工作站 ComfyUI 释放显存...", flush=True)
        gq.stop_remote_comfy()

    print(f"ALL DONE in {time.time() - t_all:.1f}s | failed={len(all_failed)}", flush=True)
    if all_failed:
        for nm, err in all_failed:
            print(f"  FAILED: {nm}: {err}", flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
