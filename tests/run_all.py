"""一键采集 G1-G4 基线数据的总控脚本。"""
from __future__ import annotations
import subprocess
import sys


def step(name, cmd):
    print(f"\n=== {name} ===")
    subprocess.check_call(cmd)


if __name__ == "__main__":
    step("0. Generate Fixtures", [sys.executable, "tests/generate_fixtures.py"])
    step("1. Verify G1 (OOXML Spec)", [sys.executable, "tests/verify_ooxml_spec.py", "--fixtures", "tests/fixtures/standard", "--out", "tmp/g1"])
    step("2. Verify G2 (Text Integrity & Audit)", [sys.executable, "tests/verify_text_integrity.py", "--fixtures", "tests/fixtures", "--out", "tmp/g2"])
    step("3. Verify G3 (Dual-Track & Dirty Recall)", [sys.executable, "tests/verify_dual_track.py", "--dirty-set", "tests/fixtures/dirty", "--clean-set", "tests/fixtures/clean", "--out", "tmp/g3"])
    step("4. Benchmark G4 (Latency)", [sys.executable, "tests/bench_convert.py", "--sample", "tests/fixtures/bench_20pages.docx", "--runs", "10", "--batch", "20"])
    print("\nALL G1-G4 CHECKS COMPLETED.")
