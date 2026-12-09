#!/usr/bin/env python3
"""
Việt hóa build-time: thay chuỗi TIẾNG TRUNG bằng TIẾNG VIỆT theo từ điển, chạy trong
Dockerfile SAU khi copy nguồn (nguồn upstream/ trong git giữ PRISTINE - chỉ bản copy
trong image bị đổi, nên sync upstream vẫn sạch).

AN TOÀN: chỉ thay các chuỗi có trong từ điển (do người soát chọn, đã xác minh
display-only, KHÔNG phải giá trị enum/status bị code so sánh). Thay theo thứ tự KEY
DÀI TRƯỚC để cụm dài không bị cụm con thay mất.

Dùng: python vietnamize.py <dict.json> <path1> [path2 ...]
  path là file hoặc thư mục (đệ quy). Chỉ đụng .py/.ts/.vue/.js/.mjs.
In số lần thay để kiểm lúc build.
"""
from __future__ import annotations

import json
import os
import sys

EXTS = (".py", ".ts", ".vue", ".js", ".mjs", ".tsx", ".jsx")


def load_dict(path: str) -> dict[str, str]:
    data = json.load(open(path, encoding="utf-8"))
    # Bỏ khóa ghi chú (bắt đầu bằng "_").
    return {k: v for k, v in data.items() if not k.startswith("_")}


def iter_files(paths: list[str]):
    for p in paths:
        if os.path.isfile(p):
            if p.endswith(EXTS):
                yield p
        else:
            for dp, _, fs in os.walk(p):
                if "node_modules" in dp or os.sep + "dist" in dp:
                    continue
                for f in fs:
                    if f.endswith(EXTS):
                        yield os.path.join(dp, f)


def main() -> int:
    if len(sys.argv) < 3:
        print("Dung: python vietnamize.py <dict.json> <path...>", file=sys.stderr)
        return 2
    mapping = load_dict(sys.argv[1])
    # Dài trước để cụm dài thay trước cụm con.
    keys = sorted(mapping.keys(), key=len, reverse=True)
    total = 0
    files = 0
    for path in iter_files(sys.argv[2:]):
        try:
            text = open(path, encoding="utf-8").read()
        except (OSError, UnicodeDecodeError):
            continue
        orig = text
        for k in keys:
            if k in text:
                cnt = text.count(k)
                text = text.replace(k, mapping[k])
                total += cnt
        if text != orig:
            open(path, "w", encoding="utf-8", newline="").write(text)
            files += 1
    print(f"[vietnamize] thay {total} lan tren {files} file")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
