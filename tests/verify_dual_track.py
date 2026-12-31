"""G3 自动化校验脚本：验证脏元素召回率、双轨输出、差异说明及纯净文档 0% 误报。"""
from __future__ import annotations
import argparse
import json
import os
import subprocess
import sys
import zipfile
from verify_ooxml_spec import assert_docx_spec


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dirty-set", required=True)
    parser.add_argument("--clean-set", required=True)
    parser.add_argument("--out", default="tmp/g3")
    parser.add_argument("--cli", default="dist/engine/cli.js")
    args = parser.parse_args()

    # 1. 脏文档必须触发双轨并保留批注于原位保留版
    dirty_files = [f for f in os.listdir(args.dirty_set) if f.endswith(".docx")]
    for fn in dirty_files:
        inp = os.path.join(args.dirty_set, fn)
        res = json.loads(
            subprocess.check_output(
                ["node", args.cli, "--input", inp, "--out", os.path.join(args.out, "dirty"), "--mode", "format-only"],
                text=True,
            encoding="utf-8",
            )
        )
        assert res["isDualTrack"] is True, f"FAIL: 脏文档未触发双轨: {fn}"
        assert "inPlaceDocx" in res["outputs"] and "diffReportDocx" in res["outputs"], "FAIL: 双轨产物不完整"
        clean_errs = assert_docx_spec(res["outputs"]["cleanDocx"])
        assert not clean_errs, f"FAIL: 双轨中的洁净重建版未满足 G1: {clean_errs}"
        with zipfile.ZipFile(res["outputs"]["inPlaceDocx"]) as z:
            assert "word/comments.xml" in z.namelist(), "FAIL: 原位保留版丢失批注!"
        print(f"[PASS] G3-Dirty({fn}): 检出 {len(res['scan']['dirtySignals'])} 类脏元素，双轨及差异说明全部生成")

    # 2. 纯净文档误报率必须 = 0%
    clean_files = [f for f in os.listdir(args.clean_set) if f.endswith(".docx")]
    for fn in clean_files:
        inp = os.path.join(args.clean_set, fn)
        res = json.loads(
            subprocess.check_output(
                ["node", args.cli, "--input", inp, "--out", os.path.join(args.out, "clean"), "--mode", "format-only"],
                text=True,
            encoding="utf-8",
            )
        )
        assert res["isDualTrack"] is False, f"FAIL: 纯净文档误触发双轨: {fn} ({res['scan']['dirtySignals']})"
        assert "inPlaceDocx" not in res["outputs"], "FAIL: 纯净文档产生了冗余文件"
        print(f"[PASS] G3-Clean({fn}): 误报 0%，严格输出单文件")


if __name__ == "__main__":
    main()
