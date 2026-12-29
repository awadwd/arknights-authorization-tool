#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 package_card/pass_scan/nameAtlas.js（通行证正面英文名模板图集）

为什么：通行证正面的粗体白色英文名是本地识别里最稳的特征（条码是装饰性的，
解不出编号；代号/小字太小认不出）。把 446 个干员英文名预先渲染成 96x16 的
二值掩码随包带一份，运行时只要把照片里的名字行归一化成同尺寸掩码做汉明距离
比对即可，不需要 canvas 当场生成字体（各端字体不一致会翻车）。

跑法（需要 Pillow + Windows 自带 Arial Bold）：
  python tools/gen_pass_name_atlas.py
产物：package_card/pass_scan/nameAtlas.js
源：utils/charStyleData.js（446 个干员的英文名）

设计：
- masks: 印刷名（大写） -> 96x16 二值位图（192 字节 -> base64 256 字符），主图集 Arial Bold
- alt_masks: 同一批键的窄体（Bahnschrift）图集，只给远拍/合照小字的兜底候选比对用
- map:   印刷名 -> 干员英文全名列表
- 异格（"Xxx the Yyy"）：通行证正面大字只印主名（如 EXUSIAI），后缀 "THE NEW COVENANT"
  是更小一号的字。所以除全名外额外给「主名」建一份别名掩码；主名可能与本体重名
  （SPECTER 同时属于 幽灵鲨 / 归溟幽灵鲨），匹配后由 map 展开成多候选让用户选。
"""
import base64
import json
import os
import re
import sys
from io import open

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "utils", "charStyleData.js")
OUT = os.path.join(ROOT, "package_card", "pass_scan", "nameAtlas.js")

W, H = 96, 16
FONTS = [
    "C:/Windows/Fonts/arialbd.ttf",
    "C:/Windows/Fonts/ARIALNB.TTF",
    "C:/Windows/Fonts/bahnschrift.ttf",
]
# 第二套图集（远拍 / 合照小字兜底用）：通行证印的英文名比 Arial Bold 窄得多，
# 合照里名字只有 15~20px 高时，Arial Bold 模板的笔画宽度对不上、原始汉明分掉到 0.38
# （和随机乱猜一样）；改用 Bahnschrift（窄体）重新渲染一套，实测同一个紧凑框里
# LEMUEN 从 0.38 → 0.30、EXUSIAI 0.29、FIAMMETTA 0.30，能排到第 1。
# 近拍单卡仍走主图集（Arial Bold），两套只在「兜底候选」里取分低的那个。
ALT_FONTS = [
    "C:/Windows/Fonts/bahnschrift.ttf",
    "C:/Windows/Fonts/ARIALNB.TTF",
]


def load_names():
    s = open(SRC, encoding="utf-8").read()
    s = re.sub(r"^[\s\S]*?export default\s+", "", s)
    s = re.sub(r";\s*$", "", s)
    doc = json.loads(s)
    out = []
    for cn, row in doc["chars"].items():
        en = row[0] if row else ""
        if en and en.strip():
            out.append((cn, en.strip()))
    return out


def pick_font(size=72, fonts=None):
    base = os.path.dirname(FONTS[0])
    for f in (fonts or FONTS):
        if os.path.exists(f):
            return f
    # 兜底：常见字体目录里找任意粗体
    for f in ("arialbd.ttf", "ARIALNB.TTF", "DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf"):
        for d in (base, "/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/truetype/liberation"):
            p = os.path.join(d, f)
            if os.path.exists(p):
                return p
    raise SystemExit("找不到可用粗体字体")


def render_bits(text, font):
    img = Image.new("L", (2600, 160), 0)
    ImageDraw.Draw(img).text((5, 5), text, fill=255, font=font)
    b = img.getbbox()
    if not b:
        return None
    g = img.crop(b).resize((W, H), Image.BOX)
    px = list(g.get_flattened_data() if hasattr(g, "get_flattened_data") else g.getdata())
    bits = bytearray((W * H + 7) // 8)
    for i, v in enumerate(px):
        if v >= 128:
            bits[i >> 3] |= 1 << (7 - (i & 7))
    return base64.b64encode(bytes(bits)).decode("ascii")


def printed_keys(en):
    up = en.upper()
    keys = [up]
    m = re.search(r"\s+the\s+", en, re.IGNORECASE)
    if m:
        prefix = up[: m.start()].strip()
        if prefix and prefix != up:
            keys.append(prefix)
    return keys


def main():
    pairs = load_names()
    font = ImageFont.truetype(pick_font(), 72)
    alt_font = None
    for f in ALT_FONTS:
        if os.path.exists(f):
            alt_font = ImageFont.truetype(f, 72)
            break
    masks = {}
    alt_masks = {}
    mapping = {}
    for cn, en in pairs:
        for key in printed_keys(en):
            if key not in masks:
                bits = render_bits(key, font)
                if bits is None:
                    continue
                masks[key] = bits
            if alt_font is not None and key not in alt_masks:
                abits = render_bits(key, alt_font)
                alt_masks[key] = abits if abits is not None else masks[key]
            mapping.setdefault(key, [])
            if not any(e["en"] == en for e in mapping[key]):
                mapping[key].append({"en": en, "cn": cn})

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    lines = [
        "// package_card/pass_scan/nameAtlas.js —— 通行证正面英文名模板图集（生成物，别手改）",
        "// 生成：python tools/gen_pass_name_atlas.py（Pillow + Arial Bold）",
        "// masks: 印刷名（大写） -> 96x16 二值位图（192 字节，base64）",
        "// map:   印刷名 -> [{en, cn}] 干员列表（异格与本体共用主名时会有多个）",
        "// 改英文名清单请改 utils/charStyleData.js 后重新生成。",
        "",
        "export const ATLAS_META = { w: %d, h: %d, version: 1 };" % (W, H),
        "",
        "export const NAME_MASKS = " + json.dumps(masks, ensure_ascii=False, indent=0).replace("\n", "") + ";",
        "",
        "// 远拍 / 合照小字兜底用的第二套模板（Bahnschrift 窄体；键与 NAME_MASKS 一致）",
        "export const NAME_MASKS_ALT = " + json.dumps(alt_masks, ensure_ascii=False, indent=0).replace("\n", "") + ";",
        "",
        "export const NAME_MAP = " + json.dumps(mapping, ensure_ascii=False, indent=0).replace("\n", "") + ";",
        "",
        "export default { ATLAS_META, NAME_MASKS, NAME_MASKS_ALT, NAME_MAP };",
        "",
    ]
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    print("names=%d keys=%d out=%s bytes=%d" % (len(pairs), len(masks), OUT, os.path.getsize(OUT)))


if __name__ == "__main__":
    main()
