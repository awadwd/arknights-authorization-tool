#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成 cardWordTpl.js：把 static/gacha/deco_e1_word.png 的 alpha 通道二值化成位图模板。

用法：python tools/gen_word_tpl.py
产物：package_card/pass_scan/cardWordTpl.js（约 9KB）
配套引擎：package_card/pass_scan/cardLocator.js（自动框卡：多尺度模板匹配 + 计数）
"""
import base64
import os
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "static", "gacha", "deco_e1_word.png")
OUT = os.path.join(ROOT, "package_card", "pass_scan", "cardWordTpl.js")
ALPHA_TH = 120


def main():
    if not os.path.isfile(SRC):
        print("missing " + SRC)
        return 1
    im = Image.open(SRC).convert("RGBA")
    w, h = im.size
    px = im.load()
    buf = bytearray((w * h + 7) // 8)
    ink = 0
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > ALPHA_TH:
                i = y * w + x
                buf[i >> 3] |= 1 << (i & 7)
                ink += 1
    b64 = base64.b64encode(bytes(buf)).decode("ascii")
    js = (
        "// 由 tools/gen_word_tpl.py 生成，勿手改；源图 static/gacha/deco_e1_word.png\n"
        "// 位图模板：alpha>120 记为 1（每像素 1 bit，行优先，base64）\n"
        "export const WORD_TPL = { w: %d, h: %d, b64: '%s' };\n" % (w, h, b64)
    )
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write(js)
    print("word tpl %dx%d ink=%d (%.1f%%) b64=%d bytes js=%d" % (w, h, ink, ink * 100.0 / (w * h), len(b64), len(js)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
