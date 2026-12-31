"""G4 性能压测脚本：测量 20 页文档单次 P95 耗时与 20 份批处理总耗时。"""
from __future__ import annotations
import argparse
import os
import subprocess
import time


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sample", required=True)
    parser.add_argument("--runs", type=int, default=30)
    parser.add_argument("--batch", type=int, default=20)
    parser.add_argument("--out", default="tmp/g4")
    parser.add_argument("--cli", default="dist/engine/cli.js")
    args = parser.parse_args()

    os.makedirs(args.out, exist_ok=True)
    latencies = []
    for i in range(args.runs):
        t0 = time.perf_counter()
        subprocess.check_call(
            ["node", args.cli, "--input", args.sample, "--out", args.out, "--mode", "format-only"],
            stdout=subprocess.DEVNULL,
        )
        latencies.append((time.perf_counter() - t0) * 1000)

    latencies.sort()
    p95 = latencies[int(len(latencies) * 0.95) - 1]

    t_batch = time.perf_counter()
    for i in range(args.batch):
        subprocess.check_call(
            ["node", args.cli, "--input", args.sample, "--out", args.out, "--mode", "format-only"],
            stdout=subprocess.DEVNULL,
        )
    batch_s = time.perf_counter() - t_batch

    print(f"G4 Bench: single_P95={p95:.1f}ms (target <=1500ms) | batch_{args.batch}={batch_s:.2f}s (target <=15s)")


if __name__ == "__main__":
    main()
