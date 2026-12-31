"""G2 自动化校验脚本：验证纯格式通道 0 篡改 + 纠偏通道 100% 留痕覆盖率 + 源文件 0 覆写。"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
import subprocess
import sys
import zipfile
from lxml import etree

NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        h.update(f.read())
    return h.hexdigest()


def extract_nonempty_paras(docx_path: str) -> list[str]:
    with zipfile.ZipFile(docx_path, "r") as z:
        doc = etree.fromstring(z.read("word/document.xml"))
    out = []
    for p in doc.xpath("./w:body/w:p", namespaces=NS):
        txt = "".join(p.xpath(".//w:t/text()", namespaces=NS))
        if txt != "":
            out.append(txt)
    return out


def extract_all_text(docx_path: str) -> str:
    with zipfile.ZipFile(docx_path, "r") as z:
        doc = etree.fromstring(z.read("word/document.xml"))
    return "".join(doc.xpath(".//w:t/text()", namespaces=NS))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--fixtures", required=True)
    parser.add_argument("--out", default="tmp/g2")
    parser.add_argument("--cli", default="dist/engine/cli.js")
    args = parser.parse_args()

    os.makedirs(args.out, exist_ok=True)
    typo_file = os.path.join(args.fixtures, "typos", "doc_typos.docx")
    orig_hash = sha256(typo_file)
    orig_paras = extract_nonempty_paras(typo_file)

    # 1. 纯格式通道：必须 0 字符变动
    res_fmt = json.loads(
        subprocess.check_output(
            ["node", args.cli, "--input", typo_file, "--out", os.path.join(args.out, "fmt"), "--mode", "format-only"],
            text=True,
            encoding="utf-8",
        )
    )
    fmt_paras = extract_nonempty_paras(res_fmt["outputs"]["cleanDocx"])
    assert sha256(typo_file) == orig_hash, "FAIL: 原文件被修改！"
    assert fmt_paras == orig_paras, f"FAIL: 纯格式通道发生文本篡改!\norig={orig_paras}\nfmt={fmt_paras}"
    print("[PASS] G2-FormatOnly: 0 字符篡改，0 原文件覆写")

    # 2. 显式纠偏通道：每个变动段落都必须 100% 写入改动清单副本
    res_ac = json.loads(
        subprocess.check_output(
            ["node", args.cli, "--input", typo_file, "--out", os.path.join(args.out, "ac"), "--mode", "autocorrect"],
            text=True,
            encoding="utf-8",
        )
    )
    assert "changeLogDocx" in res_ac["outputs"], "FAIL: 纠偏通道未生成独立改动清单副本"
    assert len(res_ac["changes"]) >= 4, f"FAIL: 预期检出>=4处纠偏记录，实际 {len(res_ac['changes'])}"
    log_plain = extract_all_text(res_ac["outputs"]["changeLogDocx"]).replace("\n", "")
    for ch in res_ac["changes"]:
        expected = ch["after"].replace("\n", "")
        assert expected in log_plain, f"FAIL: 改动未写入独立副本: {ch}"
    print(f"[PASS] G2-AutocorrectAudit: {len(res_ac['changes'])} 处改动 100% 写入改动清单副本")


if __name__ == "__main__":
    main()
