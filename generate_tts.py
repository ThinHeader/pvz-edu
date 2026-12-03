# -*- coding: utf-8 -*-
"""生成游戏所需的离线中文单字音频，并输出时间轴清单。"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = SRC / "audio" / "tts"
OUT.mkdir(parents=True, exist_ok=True)

# 从词库与题目数据中提取实际会读到的汉字。
chars = set()
for path in (SRC / "js").glob("*.js"):
    text = path.read_text(encoding="utf-8")
    chars.update(re.findall(r"h\s*:\s*'([^']+)'", text))
    chars.update(re.findall(r'char\s*:\s*"([^"]+)"', text))
# 三段式读法中的声母呼读音、韵母呼读音。
chars.update("波坡摸佛得特讷勒哥科喝鸡七西知吃诗日资刺丝衣乌迂啊喔鹅儿哀欸凹欧恩昂亨翁呀耶腰优烟央因英雍哇窝歪威弯汪约冤晕")
chars = sorted(c for c in chars if len(c) == 1 and "\u4e00" <= c <= "\u9fff")
print(f"需要生成 {len(chars)} 个汉字音频")


def srt_time(value):
    h, m, rest = value.split(":")
    s, ms = rest.split(",")
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000


def parse_srt(path):
    text = path.read_text(encoding="utf-8-sig")
    cues = []
    for block in re.split(r"\n\s*\n", text.strip()):
        lines = block.splitlines()
        if len(lines) < 2:
            continue
        times = re.findall(r"(\d\d:\d\d:\d\d,\d\d\d)", lines[1])
        if len(times) != 2:
            continue
        cues.append((srt_time(times[0]), srt_time(times[1]), "".join(lines[2:]).strip()))
    return cues


def generate_batch(batch, index):
    base = OUT / f"batch-{index:03d}"
    raw_mp3 = base.with_suffix(".raw.mp3")
    srt = base.with_suffix(".srt")
    final_mp3 = base.with_suffix(".mp3")
    text = "。".join(batch) + "。"
    cmd = [
        sys.executable, "-m", "edge_tts", "-v", "zh-CN-XiaoxiaoNeural",
        "--rate=-5%", "-t", text,
        "--write-media", str(raw_mp3), "--write-subtitles", str(srt), "--no-progress",
    ]
    if not (final_mp3.exists() and srt.exists()):
        subprocess.run(cmd, check=True)
        subprocess.run([
            "ffmpeg", "-y", "-v", "error", "-i", str(raw_mp3),
            "-codec:a", "libmp3lame", "-b:a", "32k", "-ar", "22050", "-ac", "1",
            "-map_metadata", "-1", str(final_mp3),
        ], check=True)
    cues = parse_srt(srt)
    if len(cues) != len(batch):
        raise RuntimeError(f"批次 {index} 字幕数 {len(cues)} 与字数 {len(batch)} 不一致")
    result = {}
    for char, (start, end, cue_text) in zip(batch, cues):
        clean = cue_text.replace("。", "").replace("，", "").strip()
        if clean != char:
            raise RuntimeError(f"批次 {index} 字幕不匹配: {char!r} != {cue_text!r}")
        result[char] = [f"audio/tts/batch-{index:03d}.mp3", round(max(0, start - 0.02), 3), round(end + 0.06, 3)]
    return result


manifest = {}
batch_size = 80
for index, start in enumerate(range(0, len(chars), batch_size)):
    batch = chars[start:start + batch_size]
    print(f"生成批次 {index + 1}/{(len(chars) + batch_size - 1) // batch_size}: {batch[0]}–{batch[-1]}")
    manifest.update(generate_batch(batch, index))

js = "/* 离线中文单字音频时间轴（由 generate_tts.py 生成） */\n'use strict';\nconst TTS_MANIFEST = " + json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + ";\n"
(SRC / "js" / "tts-manifest.js").write_text(js, encoding="utf-8")
print(f"完成：{len(manifest)} 字，清单已写入 src/js/tts-manifest.js")
