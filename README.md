<div align="center">
  <img src="./assets/icon.png" alt="公文转换图标" width="96" height="96" />
  <h1>公文转换</h1>
  <p>面向 Windows（Win7–Win11）、统信 UOS（x64/arm64）与龙芯（LoongArch64）的离线公文正文一键格式转换工具</p>
  <p>
    <a href="https://github.com/xistrand/gongwen-convert/releases/latest">
      <img src="https://img.shields.io/github/v/release/xistrand/gongwen-convert?label=立即下载&color=E04E44&style=flat-square" alt="Latest Release" />
    </a>
    <img src="https://img.shields.io/badge/Windows-Win7%20SP1%20~%20Win11-2563EB?style=flat-square" alt="Windows" />
    <img src="https://img.shields.io/badge/国产系统-统信%20UOS%20%7C%20龙芯%20LoongArch64-DC2626?style=flat-square" alt="UOS & LoongArch" />
    <img src="https://img.shields.io/badge/运行模式-纯本地离线引擎-059669?style=flat-square" alt="Offline Engine" />
  </p>
</div>

---

## 快速下载与版本选择

前往 **[Releases 发布页](https://github.com/xistrand/gongwen-convert/releases/latest)** 或 **GitHub Actions 构建产物** 下载对应平台包：

| 平台与芯片 | 推荐包名关键词 | 说明 |
| :--- | :--- | :--- |
| **Windows 64 位**（Win7–Win11） | `win-x64-portable.exe` | 绝大多数办公电脑首选 |
| **Windows 32 位**（老旧 Win7） | `win-ia32-portable.exe` | 专供 32 位系统 |
| **统信 UOS（兆芯 / 海光 / Intel / AMD）** | `linux-x64.deb` / `linux-x64.tar.gz` | 开开发者模式装 `.deb`；未开开发者模式解压 `.tar.gz` 运行 `启动公文转换.sh` |
| **统信 UOS（飞腾 / 鲲鹏 arm64）** | `linux-arm64.deb` / `linux-arm64.tar.gz` | 同上，支持免安装绿色运行 |
| **龙芯新世界（UOS 25 / ABI 2.0）** | `linux-loong64.deb` / `linux-loong64.tar.gz` | 基于 `loong64`（glibc ≥ 2.38） |
| **龙芯旧世界（UOS V20 / ABI 1.0）** | `linux-loongarch64.deb` / `linux-loongarch64.tar.gz` | 面向 UOS V20（1060/1070）龙芯 3A5000/3A6000 |

---

## 核心功能

* **极速零配置，拖入即转**：纯本地直写标准 OOXML（`.docx`），不依赖本机 WPS/Word 进程，永不覆写原件。
* **国标公文排版**：A4、天头 37mm / 订口 28mm、版心 156×225mm（22 行 × 28 字）、二号方正小标宋标题、三号仿宋_GB2312 正文与 Times New Roman 数字、段首小标题同行正文自动切回仿宋、四号半角宋体一字线单右双左页码。
* **格式详情与自定义常用预设**：右上角抽屉透明查看各级字体、字号与行距，支持复制新建、自定义名称并「设为常用」。
* **复杂文档双轨兜底**：含批注、脚注、浮动文本框、复杂合并表格或隐藏底纹时自动产出「洁净重建版 + 原位保留版 + 版本差异说明」。
* **公文字体智能检测与按需安装**：Windows 支持免管理员临时加载（零 UAC）与永久安装；统信 UOS / Linux 支持免密码写入 `~/.local/share/fonts/gongwen-convert`（永久生效），缺字提供直链。
* **`.wps` / `.doc` 手动转 `.docx` 教程**：零 COM 卡死风险，拖入旧格式自动弹出 3 步转换指南。

---

## 本地与云端打包说明

### 1. GitHub 云端一键打包统信 UOS（x64/arm64）与龙芯专版
推送代码到 GitHub 后，进入仓库顶部 **Actions → 「打包统信 UOS 与龙芯专版」 → Run workflow**，云端会自动产出全部 Linux/UOS 与龙芯成品包（无需本地装虚拟机）。

### 2. 本地 Windows 打包（Win11 / Win10，无需 Python）
将合法获取的 3 款公文字体放入 `assets/fonts/`，运行：
```cmd
npm install --legacy-peer-deps
npm run build
npm run test:smoke
npm run dist:win
```

### 3. 本地组装龙芯专版（任意系统）
```bash
npm run build
node scripts/build-loongarch.js --arch loong64 --electron-zip /path/to/electron-linux-loong64.zip
# UOS V20 旧世界请改为 --arch loongarch64 并传入旧世界 Electron zip
```
