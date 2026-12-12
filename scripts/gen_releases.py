#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成站点用的 releases.json。

用法：
    python scripts/gen_releases.py            # 拉最新 releases，缺 digest 就下载安装包算 SHA256
    python scripts/gen_releases.py --no-download   # 只读 API 提供的 digest，不下载文件
    GITHUB_TOKEN=xxx python scripts/gen_releases.py  # 提高 API 限额

设计要点：
- 网站上线后只读同源的 releases.json，不再请求 api.github.com，彻底避开 CORS 与限额
- SHA256 优先取 Release asset 的 digest 字段；拿不到时把安装包流式下载一遍自己算
- 生成失败时保留旧文件，不让线上版本信息变成空白
"""

import argparse
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone

REPO = "1kk449/AJPL-Launcher"
API = "https://api.github.com/repos/{repo}/releases?per_page={n}"
USER_AGENT = "ajpl-site-generator/1.0"


def http_json(url, token=None):
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": USER_AGENT,
    }
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def sha256_of_url(url):
    """流式下载并计算 SHA256，避免一次性读进内存。"""
    digest = hashlib.sha256()
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=300) as resp:
        total = int(resp.headers.get("Content-Length") or 0)
        done = 0
        while True:
            chunk = resp.read(1 << 18)
            if not chunk:
                break
            digest.update(chunk)
            done += len(chunk)
            if total:
                pct = done * 100 // total
                sys.stdout.write("\r    下载中 %3d%%  %.1f / %.1f MB" % (
                    pct, done / 1048576, total / 1048576))
                sys.stdout.flush()
    if total:
        sys.stdout.write("\n")
    return digest.hexdigest()


def is_installer(name):
    """与启动器、前端保持一致的安装包规则。"""
    n = (name or "").lower()
    return n.startswith("ajpl") and "_setup-windows-x64" in n and n.endswith(".exe")


def pick_installer(assets, download, token):
    for asset in assets or []:
        if not is_installer(asset.get("name")):
            continue

        sha = ""
        raw = asset.get("digest") or ""
        if raw.lower().startswith("sha256:"):
            sha = raw[7:].strip().lower()

        if not sha and download:
            print("  安装包没有 digest，下载后自行计算：%s" % asset.get("name"))
            sha = sha256_of_url(asset.get("browser_download_url"))

        return {
            "name": asset.get("name"),
            "url": asset.get("browser_download_url"),
            "size": asset.get("size") or 0,
            "sha256": sha,
        }
    return None


def build(n, download, token):
    print("拉取 %s 的 Releases ..." % REPO)
    releases = http_json(API.format(repo=REPO, n=n), token)

    out = []
    for rel in releases:
        if rel.get("draft"):
            continue
        print("  %-16s %s" % (rel.get("tag_name"), rel.get("published_at", "")))
        installer = pick_installer(rel.get("assets"), download, token)
        out.append({
            "tag": rel.get("tag_name") or "",
            "name": rel.get("name") or rel.get("tag_name") or "",
            "body": rel.get("body") or "",
            "prerelease": bool(rel.get("prerelease")),
            "publishedAt": rel.get("published_at") or rel.get("created_at") or "",
            "url": rel.get("html_url") or "",
            "installer": installer,
        })

    return {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "repo": REPO,
        "releases": out,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--per-page", type=int, default=8)
    parser.add_argument("--no-download", action="store_true",
                        help="只读 API digest，缺 digest 时 sha256 留空")
    parser.add_argument("--out", default=None)
    args = parser.parse_args()

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_path = args.out or os.path.join(root, "releases.json")
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")

    try:
        data = build(args.per_page, not args.no_download, token)
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as exc:
        print("\n生成失败：%s" % exc)
        print("已保留原有的 releases.json，未做覆盖。")
        return 1

    if not data["releases"]:
        print("没有任何 Release，未写入文件。")
        return 1

    tmp = out_path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as fp:
        json.dump(data, fp, ensure_ascii=False, indent=2)
        fp.write("\n")
    os.replace(tmp, out_path)

    latest = next((r for r in data["releases"] if r["installer"]), data["releases"][0])
    ins = latest["installer"]
    print("\n已写入 %s" % out_path)
    print("  最新版本：%s" % latest["tag"])
    if ins:
        print("  安装包：%s" % ins["name"])
        print("  体积：%.1f MB" % (ins["size"] / 1048576 if ins["size"] else 0))
        print("  SHA256：%s" % (ins["sha256"] or "（缺失，建议去掉 --no-download 重跑）"))
    return 0


if __name__ == "__main__":
    sys.exit(main())