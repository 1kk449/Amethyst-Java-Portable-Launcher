# AJPL 官网（静态站）

AJPL — Amethyst Java Portable Launcher 的单页宣传站。纯静态，无框架、无 CDN、无外部字体与图片，全部视觉由 HTML / CSS / 内联 SVG 绘制。

## 文件

| 文件 | 作用 |
| --- | --- |
| `index.html` | 页面结构（导航 / Hero / 功能介绍 / 更新日志 / 下载 / 页脚） |
| `styles.css` | 全部样式与响应式（紫黑 + 紫水晶、硬边切角、网格与辉光） |
| `main.js` | 导航滚动态、滚动渐显、渲染版本信息与 SHA256 校验行 |
| `releases.json` | **构建产物**，由脚本预生成的版本数据（含安装包 SHA256） |
| `scripts/gen_releases.py` | 拉 GitHub Releases，生成 `releases.json` |
| `update_site.bat` | 双击即可重新生成 `releases.json` |
| `favicon.svg` | 站点图标（紫水晶） |

## 为什么用预生成的 json

线上页面**不再请求 api.github.com**，只读同源的 `releases.json`，因此：

- 没有 CORS 问题（浏览器直接调 GitHub API 会被跨域拦）
- 不受未认证请求每小时 60 次的限额影响
- 首屏更快，GitHub 抽风也不影响站点

前端仍保留兜底：`releases.json` 读不到时退回 GitHub API，再失败就显示降级文案并给 Releases 链接。

## 发新版本后怎么更新

```bat
update_site.bat
```

或手动：

```bash
python scripts/gen_releases.py
# 缺 digest 时会下载安装包自己算 SHA256；不想下载就加 --no-download
# 有 token 时： set GITHUB_TOKEN=xxx
```

生成失败不会覆盖旧文件，线上信息不会变空。

## SHA256 校验

- 数据来源：优先读 Release asset 的 `digest` 字段；没有就把安装包流式下载一遍本地计算
- 页面展示在下载区，带一键复制
- 用户侧校验：`certutil -hashfile AJPL.v1.0.2-beta_Setup-Windows-x64.exe SHA256`
- 只认文件名以 `ajpl` 开头、含 `_setup-windows-x64`、`.exe` 结尾的 asset，和启动器更新检测的规则一致

## 本地预览

```bash
cd web
python -m http.server 8899
# 打开 http://127.0.0.1:8899/
```

必须走 http：`file://` 下 `fetch('releases.json')` 会被浏览器拦，只能退化到 GitHub API（多半也失败）。

## 部署到 GitHub Pages

1. 把本目录内容（含 `releases.json`，不必带 `scripts/`）推到仓库的 `docs/` 或独立 `gh-pages` 分支
2. 仓库 Settings → Pages → Source 选对应目录
3. 自定义域名在 Pages 里填 `CNAME`

## 维护约定

- 版本号、体积、SHA256、更新内容全部来自 `releases.json`，不要写死在 HTML 里
- 每次发 Release 后跑一次 `update_site.bat` 再提交，页面才会更新
- Hero 右侧是 CSS 画的窗口示意，不是截图，改版时同步改 `hero` 里的 mock 结构
- 保留 `clip-path` 切角，全局不要加 `border-radius`