"""G1 自动化校验脚本：核查输出 .docx 的 OOXML 硬规范参数。"""
from __future__ import annotations
import argparse
import json
import os
import re
import subprocess
import sys
import zipfile
from lxml import etree

NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}


def assert_docx_spec(docx_path: str) -> list[str]:
    errors = []
    with zipfile.ZipFile(docx_path, "r") as z:
        doc = etree.fromstring(z.read("word/document.xml"))
        settings = etree.fromstring(z.read("word/settings.xml"))
        footer1 = etree.fromstring(z.read("word/footer1.xml"))
        footer2 = etree.fromstring(z.read("word/footer2.xml"))

    sect = doc.xpath(".//w:body/w:sectPr", namespaces=NS)
    if not sect:
        return ["缺少 w:body/w:sectPr"]
    sp = sect[-1]

    # 1. A4 尺寸 210mm x 297mm
    pgSz = sp.find("w:pgSz", namespaces=NS)
    if pgSz is None or pgSz.get(f"{{{NS['w']}}}w") != "11906" or pgSz.get(f"{{{NS['w']}}}h") != "16838":
        errors.append("页面尺寸非标准 A4 (11906x16838 dxa)")

    # 2. 页边距（天头 37mm±1mm, 订口 28mm±1mm, 版心 156x225mm, 页脚距底 7mm 下偏）
    pgMar = sp.find("w:pgMar", namespaces=NS)
    if pgMar is None:
        errors.append("缺少 w:pgMar")
    else:
        top = int(pgMar.get(f"{{{NS['w']}}}top", "0"))
        left = int(pgMar.get(f"{{{NS['w']}}}left", "0"))
        right = int(pgMar.get(f"{{{NS['w']}}}right", "0"))
        bottom = int(pgMar.get(f"{{{NS['w']}}}bottom", "0"))
        footer = int(pgMar.get(f"{{{NS['w']}}}footer", "0"))
        if abs(top - 2098) > 57:
            errors.append(f"天头超出 37mm±1mm: {top} dxa")
        if abs(left - 1588) > 57:
            errors.append(f"订口超出 28mm±1mm: {left} dxa")
        if abs((11906 - left - right) - 8844) > 57:
            errors.append(f"版心宽度偏离 156mm: {11906 - left - right} dxa")
        if abs((16838 - top - bottom) - 12756) > 57:
            errors.append(f"版心高度偏离 225mm: {16838 - top - bottom} dxa")
        if abs((bottom - footer) - 397) > 30:
            errors.append(f"页码一字线距版心下边缘偏离 7mm: {bottom - footer} dxa")

    # 3. 22 行 x 28 字网格
    grid = sp.find("w:docGrid", namespaces=NS)
    if grid is None or grid.get(f"{{{NS['w']}}}type") != "linesAndChars":
        errors.append("缺少 linesAndChars 文档网格")

    # 4. 奇偶页不同与单右双左 4 号宋体页码
    if not settings.xpath(".//w:evenAndOddHeaders", namespaces=NS):
        errors.append("settings.xml 未开启 evenAndOddHeaders")
    f1_jc = footer1.xpath(".//w:jc/@w:val", namespaces=NS)
    f2_jc = footer2.xpath(".//w:jc/@w:val", namespaces=NS)
    if "right" not in f1_jc or "left" not in f2_jc:
        errors.append(f"奇偶页码对齐错误: odd={f1_jc}, even={f2_jc}")
    f1_sz = footer1.xpath(".//w:sz/@w:val", namespaces=NS)
    if "28" not in f1_sz:
        errors.append(f"页码字号非 4 号 (28 half-pt): {f1_sz}")

    # 5. 检查标题/正文/数字及存在的各级序数字体
    fonts_used = set(doc.xpath(".//w:rFonts/@w:eastAsia", namespaces=NS))
    ascii_fonts = set(doc.xpath(".//w:rFonts/@w:ascii", namespaces=NS))
    paras_text = ["".join(p.xpath(".//w:t/text()", namespaces=NS)).strip() for p in doc.xpath("./w:body/w:p", namespaces=NS)]

    if "方正小标宋简体" not in fonts_used:
        errors.append("未写入标题规范字体：方正小标宋简体")
    if "仿宋_GB2312" not in fonts_used:
        errors.append("未写入正文规范字体：仿宋_GB2312")
    if any(re.match(r"^[一二三四五六七八九十百]+、", t) for t in paras_text) and "黑体" not in fonts_used:
        errors.append(f"一级序数字体缺失黑体: {fonts_used}")
    if any(re.match(r"^（[一二三四五六七八九十百]+）", t) for t in paras_text) and "楷体_GB2312" not in fonts_used:
        errors.append(f"二级序数字体缺失楷体_GB2312: {fonts_used}")
    if "Times New Roman" not in ascii_fonts:
        errors.append("数字/西文未写入 Times New Roman")

    return errors


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--fixtures", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--cli", default="dist/engine/cli.js")
    args = parser.parse_args()

    os.makedirs(args.out, exist_ok=True)
    files = [f for f in os.listdir(args.fixtures) if f.endswith(".docx")]
    passed = 0
    for fn in files:
        inp = os.path.join(args.fixtures, fn)
        res_raw = subprocess.check_output(
            ["node", args.cli, "--input", inp, "--out", args.out, "--mode", "format-only"],
            text=True,
            encoding="utf-8",
        )
        res = json.loads(res_raw)
        errs = assert_docx_spec(res["outputs"]["cleanDocx"])
        if errs:
            print(f"[FAIL] {fn}: {errs}")
        else:
            print(f"[PASS] {fn} -> {res['outputs']['cleanDocx']}")
            passed += 1

    print(f"G1 Summary: {passed}/{len(files)} PASS ({(passed/max(1,len(files)))*100:.1f}%)")
    sys.exit(0 if passed == len(files) else 1)


if __name__ == "__main__":
    main()
