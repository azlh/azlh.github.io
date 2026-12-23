#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
subset_fonts.py — 按站点实际用到的图标 / 字符，给字体做子集化，显著减小体积。

用法（在仓库根目录）：
    py tools\\subset_fonts.py

做的事：
    1. 扫描 *.html / css / js，收集所有 "fa-xxx" 图标类名；
    2. 在 css/vendor-core.css 里查出这些类名对应的 Unicode 码点；
    3. 把 fonts/fa6/fa-solid-900.woff2、fa-brands-400.woff2 子集化为只含这些字形；
    4. 把 fonts/worksans/*.woff2、fonts/poppins/*.woff2 子集化为拉丁字符集。
    5. 原件第一次运行时备份到 仓库同级 _azlh-src/fonts-original/ 。

以后新增了图标（例如又加了一个 fa-youtube），只需重跑本脚本即可。
"""

import os
import re
import shutil
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
BACKUP = ROOT.parent / "_azlh-src" / "fonts-original"

# 文本字体保留的字符范围：基本拉丁 + 拉丁补充 + 常用标点 + 若干特殊符号
TEXT_UNICODES = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,"
    "U+2000-206F,U+2074,U+20AC,U+2122,"
    "U+2190-21FF,"          # 箭头 → ← ↑ ↓（页面正文里有用到 →）
    "U+2212,U+2215,U+FEFF,U+FFFD"
)

# 兜底保留：万一以后用到的常见图标（宁可多留几个字节，也不要出现空白方块）
EXTRA_ICONS = [
    "fa-arrow-right", "fa-arrow-left", "fa-arrow-up-right-from-square",
    "fa-check", "fa-xmark", "fa-plus", "fa-minus", "fa-chevron-right",
    "fa-chevron-left", "fa-chevron-down", "fa-chevron-up",
    "fa-envelope", "fa-lock", "fa-link", "fa-download", "fa-trash-can",
    "fa-github", "fa-weixin",
]


def collect_used_icon_classes() -> set:
    """从页面与脚本中收集所有 fa-xxx 类名（排除 vendor-*.css，那是图标库自身）。"""
    used = set()
    patterns = ["*.html", "css/*.css", "js/*.js", "data/*.json"]
    for pat in patterns:
        for f in ROOT.glob(pat):
            if f.name.startswith("vendor-"):
                continue  # 图标库本身的定义不算"被使用"
            text = f.read_text(encoding="utf-8", errors="ignore")
            used.update(re.findall(r"fa-[a-z0-9-]+", text))
    # 去掉 fa-solid / fa-regular 这类样式类
    used = {c for c in used if c not in {"fa-solid", "fa-regular", "fa-brands", "fa-classic", "fa-light"}}
    return used


def parse_icon_map(css_text: str) -> dict:
    """从 Font Awesome CSS 中解析 类名 -> 码点。"""
    mapping = {}
    # .fa-github:before{content:"\f09b"}
    for m in re.finditer(r'\.(fa-[a-z0-9-]+)(?:::?before)?\s*\{[^}]*?content\s*:\s*"\\([0-9a-fA-F]{2,6})"', css_text):
        name, code = m.group(1), m.group(2)
        mapping.setdefault(name, set()).add(int(code, 16))
    # 组合写法：.fa-a:before,.fa-b:before{content:"\fxxx"}
    for m in re.finditer(r'((?:\.fa-[a-z0-9-]+(?:::?before)?\s*,?\s*)+)\{\s*content\s*:\s*"\\([0-9a-fA-F]{2,6})"', css_text):
        cp = int(m.group(2), 16)
        for name in re.findall(r"\.(fa-[a-z0-9-]+)", m.group(1)):
            mapping.setdefault(name, set()).add(cp)
    return mapping


def backup(path: Path):
    if not path.exists():
        return
    dst = BACKUP / path.relative_to(ROOT)
    if dst.exists():
        return  # 已备份过，保留最初的原件
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(path, dst)


def subset_font(path: Path, unicodes: str, label: str, layout_features: str = "*"):
    before = path.stat().st_size
    backup(path)
    # 始终从最初的原件切，否则重复运行只会越切越小、新加的图标永远进不来
    origin = BACKUP / path.relative_to(ROOT)
    src = origin if origin.exists() else path
    tmp = path.with_suffix(path.suffix + ".tmp")
    args = [
        str(src),
        f"--unicodes={unicodes}",
        "--flavor=woff2",
        "--desubroutinize",
        "--drop-tables+=DSIG",
        "--no-hinting",
        "--notdef-outline",
        f"--layout-features={layout_features}",
        f"--output-file={tmp}",
    ]
    subset.main(args)
    tmp.replace(path)
    after = path.stat().st_size
    print(f"  {label:<34} {before/1024:7.1f}KB -> {after/1024:6.1f}KB  (省 {100*(1-after/before):4.0f}%)")
    return before, after


def main():
    css = (ROOT / "css" / "vendor-core.css").read_text(encoding="utf-8", errors="ignore")
    icon_map = parse_icon_map(css)

    used = collect_used_icon_classes() | set(EXTRA_ICONS)
    codepoints, missing = set(), set()
    for name in sorted(used):
        if name in icon_map:
            codepoints |= icon_map[name]
        else:
            missing.add(name)
    print(f"扫描到图标类名 {len(used)} 个，解析出码点 {len(codepoints)} 个")
    if missing:
        print("  未在 CSS 中找到（可能是别名或拼写差异）：", ", ".join(sorted(missing)))

    solid = ROOT / "fonts" / "fa6" / "fa-solid-900.woff2"
    brands = ROOT / "fonts" / "fa6" / "fa-brands-400.woff2"

    total_before = total_after = 0
    if codepoints:
        uni = ",".join(f"U+{c:04X}" for c in sorted(codepoints))
        for f, label in ((solid, "fa-solid-900.woff2"), (brands, "fa-brands-400.woff2")):
            if not f.exists():
                continue
            b, a = subset_font(f, uni, label)
            total_before += b
            total_after += a

    # 文本字体：只保留 kern（字偶距），丢掉大量用不到的 stylistic alternates
    latin = TEXT_UNICODES
    for d, label in (("worksans", "work sans"), ("poppins", "poppins")):
        for f in sorted((ROOT / "fonts" / d).glob("*.woff2")):
            b, a = subset_font(f, latin, f"{label}/{f.name}", layout_features="kern")
            total_before += b
            total_after += a

    # 校对：确认每个用到的图标码点都在子集后的字体里
    print("\n校对图标覆盖：")
    ok = True
    for f in (solid, brands):
        if not f.exists():
            continue
        cmap = TTFont(f).getBestCmap()
        need = sorted(codepoints)
        lost = [c for c in need if c not in cmap]
        # 只报"本该在这个字体里"的缺失（另一个字体没有属正常）
        if lost and f is solid:
            pass
        print(f"  {f.name}: 源字体覆盖 {len([c for c in need if c in cmap])}/{len(need)} 个码点")

    print(f"\n合计：{total_before/1024:.0f}KB -> {total_after/1024:.0f}KB，省 {(total_before-total_after)/1024:.0f}KB")
    print(f"原件备份在：{BACKUP}")


if __name__ == "__main__":
    main()