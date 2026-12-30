# -*- coding: utf-8 -*-
"""生成 package_card/pass_scan/nameTpl.js（通行证英文名的灰度模板，供 visionSoft.js 用）

和旧的 nameAtlas.js（96x16 二值掩码 + 汉明距离）不同，这里是「灰度模板 + 归一化互相关」：
  · 模板：每个英文名用 3 套粗体字（Bahnschrift / Franklin Gothic Medium / Segoe UI Black）
    在 96px 渲染，裁到字框，再按面积均值缩成 64x12 灰度，量化到 8 级（3bit）保存；
  · 运行时：把候选文字行同样缩成 64x12 灰度（按白字权重），零均值单位化后与模板做点积，
    分数就是归一化相关系数（0~1，越大越像）；
  · 宽高比：每个名字记录自然宽高比 KEYASP（3 字体平均 × 0.64 的版面压缩比），
    匹配时只比较宽高比在 [0.60, 1.65] 倍范围内的名字，既提速也压误报。

为什么不用旧图集：二值汉明对字重/缩放很敏感，合照小字（15~22px 高）经常整行认错；
灰度相关对模糊、抗锯齿、反光更稳，实测 11 张合照裁片 top1 从 2/11 升到 9~10/11。

跑法：python tools/gen_pass_tpl.py
源：package_card/pass_scan/nameAtlas.js 的 NAME_MASKS 键（即全部印刷名）
产物：package_card/pass_scan/nameTpl.js
"""
import base64
import io
import json
import math
import os
import re
import sys
import unicodedata

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATLAS = os.path.join(ROOT, "package_card", "pass_scan", "nameAtlas.js")
OUT = os.path.join(ROOT, "package_card", "pass_scan", "nameTpl.js")

GW, GH = 64, 12
LEVELS = 8  # 3bit
FONTS = [
    ("bahnschrift", "C:/Windows/Fonts/bahnschrift.ttf"),
    ("framd", "C:/Windows/Fonts/framd.ttf"),
    ("seguibl", "C:/Windows/Fonts/seguibl.ttf"),
    # 模拟抽卡 Next 卡面 / 海报大图的系统字重 800 实测落到 PingFang SC Heavy，
    # 与前三套窄体字差异较大（COURIER→SOLDIER、WINDSCOOT→ELA 都是它贡献的错认）；
    # 本机装在用户字体目录，找不到就跳过这档（不报错，退化为原来的 3 字体）。
    ("pingfang", os.path.join(os.path.expandvars("%LOCALAPPDATA%"), "Microsoft", "Windows", "Fonts", "PingFang Heavy.ttf")),
]
FONTS = [(name, fp) for name, fp in FONTS if name != "pingfang" or os.path.exists(fp)]


def load_keys():
    s = io.open(ATLAS, encoding="utf-8").read()
    m = re.search(r"export const NAME_MASKS = (\{.*?\});\n", s, re.S)
    return list(json.loads(m.group(1)).keys())


def box_resize_u8(src, w, h, nw, nh):
    """与 visionSoft.js 的 obsNorm 完全一致的缩放规则（复刻 Pillow BOX）：
    源像素中心落在窗口内的等权平均；先垂直后水平，两遍逐遍取整到 8bit。"""
    mid = [0] * (nh * w)
    sy = h / float(nh)
    fs = sy if sy > 1 else 1.0
    for gy in range(nh):
        center = (gy + 0.5) * sy
        i0 = max(0, math.floor(center - 0.5 * fs))
        i1 = min(h, math.ceil(center + 0.5 * fs))
        idx = [i for i in range(i0, i1) if -0.5 <= (i + 0.5 - center) / fs < 0.5]
        if not idx:
            idx = [min(h - 1, max(0, math.floor(center)))]
        n = len(idx)
        for x in range(w):
            s = 0
            for i in idx:
                s += src[i * w + x]
            mid[gy * w + x] = math.floor(s / n + 0.5)
    out = [0] * (nw * nh)
    sx = w / float(nw)
    fs = sx if sx > 1 else 1.0
    for gx in range(nw):
        center = (gx + 0.5) * sx
        i0 = max(0, math.floor(center - 0.5 * fs))
        i1 = min(w, math.ceil(center + 0.5 * fs))
        idx = [i for i in range(i0, i1) if -0.5 <= (i + 0.5 - center) / fs < 0.5]
        if not idx:
            idx = [min(w - 1, max(0, math.floor(center)))]
        n = len(idx)
        for gy in range(nh):
            s = 0
            base = gy * w
            for i in idx:
                s += mid[base + i]
            v = math.floor(s / n + 0.5)
            out[gy * nw + gx] = 255 if v > 255 else v
    return out


def render(text, fp):
    ft = ImageFont.truetype(fp, 96)
    im = Image.new("L", (4000, 300), 0)
    ImageDraw.Draw(im).text((20, 20), text, fill=255, font=ft)
    b = im.getbbox()
    if not b:
        return None, 1.0
    cr = im.crop(b)
    ar = cr.width / float(cr.height)
    raw = list(cr.get_flattened_data() if hasattr(cr, "get_flattened_data") else cr.getdata())
    u8 = box_resize_u8(raw, cr.width, cr.height, GW, GH)
    a = [v / 255.0 for v in u8]
    return a, ar


class BitWriter:
    def __init__(self):
        self.out = bytearray()
        self.acc = 0
        self.n = 0

    def put(self, v, bits):
        self.acc = (self.acc << bits) | (v & ((1 << bits) - 1))
        self.n += bits
        while self.n >= 8:
            self.n -= 8
            self.out.append((self.acc >> self.n) & 255)
            self.acc &= (1 << self.n) - 1

    def finish(self):
        if self.n > 0:
            self.out.append((self.acc << (8 - self.n)) & 255)
            self.acc = 0
            self.n = 0
        return bytes(self.out)


_EXTRA_FOLD = str.maketrans({"Ł": "L", "Ø": "O", "Đ": "D", "Æ": "AE", "Œ": "OE", "ß": "SS", "Þ": "TH"})


def strip_accents(s):
    """去掉变音符（Й→И、Ё→Е、Š→S、Á→A、Ū→U…）。
    小程序/海报上的大字号里，字母上方的短音符/点常被判为「溢出到色块外」或被行带裁掉
    （Next 卡面 ВИЙ 的 Й 短音符跑到色块外面，框里只剩 ВИИ），因此给这类名字额外
    存一套无变音符模板，匹配时取最高分。"""
    out = []
    for ch in s:
        d = unicodedata.normalize("NFD", ch)
        d = "".join(c for c in d if unicodedata.category(c) != "Mn")
        out.append(d.translate(_EXTRA_FOLD) if len(d) <= 1 else d)
    return "".join(out)


def main():
    keys = load_keys()
    alt_pairs = []
    for k in keys:
        sk = strip_accents(k)
        if sk and sk != k:
            alt_pairs.append((k, sk))
    alt_keys = [sk for _, sk in alt_pairs]
    alt_of = [keys.index(k) for k, _ in alt_pairs]
    render_list = [(k, k) for k in keys] + list(alt_pairs)
    ntot = len(render_list)
    nvals = GW * GH
    bw = BitWriter()
    ars = {}
    missing = 0
    for fname, fp in FONTS:
        if not os.path.exists(fp):
            raise SystemExit("missing font: " + fp)
        ars[fname] = {}
        for idx, (orig, text) in enumerate(render_list):
            a, ar = render(text, fp)
            if a is None:
                # 该字体缺这个字形：写全 0 模板，运行时按低分忽略
                missing += 1
                for _ in range(nvals):
                    bw.put(0, 3)
                continue
            ars[fname][idx] = ar
            mx = LEVELS - 1
            for v in a:
                bw.put(int(round(v * mx)), 3)
    raw = bw.finish()
    asp = []
    for idx in range(len(keys)):
        vs = [ars[f][idx] for f, _ in FONTS if idx in ars[f]]
        asp.append(round(sum(vs) / len(vs) * 0.64, 3) if vs else 1.0)
    alt_asp = []
    for idx in range(len(keys), ntot):
        vs = [ars[f][idx] for f, _ in FONTS if idx in ars[f]]
        alt_asp.append(round(sum(vs) / len(vs) * 0.64, 3) if vs else 1.0)

    b64 = base64.b64encode(raw).decode("ascii")
    lines = [
        "// package_card/pass_scan/nameTpl.js —— 通行证英文名灰度模板（生成物，别手改）",
        "// 生成：python tools/gen_pass_tpl.py（Pillow + Bahnschrift/Franklin Gothic/Segoe UI Black/PingFang Heavy）",
        "// TPL_KEYS: 印刷名（大写）；TPL_ASP: 自然宽高比（已乘版面压缩 0.64）；",
        "// TPL_ALT_KEYS/TPL_ALT_OF/TPL_ALT_ASP: 去变音符的备用模板（映射回原 key）；",
        "// TPL_B64:  3bit 量化灰度模板，按 [font][key...主模板+备用模板] 顺序，每个 64x12=768 值，3 字节=8 值",
        "export const TPL_META = { w: %d, h: %d, levels: %d, fonts: %d, version: 2 };" % (GW, GH, LEVELS, len(FONTS)),
        "",
        "export const TPL_KEYS = " + json.dumps(keys, ensure_ascii=False) + ";",
        "",
        "export const TPL_ASP = " + json.dumps(asp) + ";",
        "",
        "export const TPL_ALT_KEYS = " + json.dumps(alt_keys, ensure_ascii=False) + ";",
        "",
        "export const TPL_ALT_OF = " + json.dumps(alt_of) + ";",
        "",
        "export const TPL_ALT_ASP = " + json.dumps(alt_asp) + ";",
        "",
        "export const TPL_B64 = '" + b64 + "';",
        "",
        "export default { TPL_META, TPL_KEYS, TPL_ASP, TPL_ALT_KEYS, TPL_ALT_OF, TPL_ALT_ASP, TPL_B64 };",
        "",
    ]
    with io.open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines))
    print("keys=%d alt=%d fonts=%d missing=%d raw=%d b64=%d out=%s bytes=%d" % (
        len(keys), len(alt_keys), len(FONTS), missing, len(raw), len(b64), OUT, os.path.getsize(OUT)))


if __name__ == "__main__":
    main()
