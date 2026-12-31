# 公文转换 (v0.2.0)

支持 **Windows 7 SP1 / Win8 / Win10 / Win11（64位 + 32位）** 的离线公文正文一键转换工具。

## Win11 打包步骤（无需安装 Python）

1. 将 3 个公文字体放入 `assets/fonts/` 目录：
   - `方正小标宋简体.ttf`
   - `仿宋_GB2312.ttf`
   - `楷体_GB2312.ttf`
2. 安装依赖：
   ```cmd
   npm install --legacy-peer-deps
   ```
3. 冒烟验证（无需 Python）：
   ```cmd
   npm run build
   npm run test:smoke
   ```
4. 一键打包 **64 位 + 32 位** 离线版本：
   ```cmd
   npm run dist:win
   ```
   也可单独打包：`npm run dist:win64`（仅 64 位）或 `npm run dist:win32`（仅 32 位）。

打包成品位（无需额外安装字体）于 `release/` 目录：
- 64 位单文件：`release/公文转换-0.2.0-win-x64-portable.exe`（及绿色目录 `release/win-unpacked/`）
- 32 位单文件：`release/公文转换-0.2.0-win-ia32-portable.exe`（及绿色目录 `release/win-ia32-unpacked/`）
