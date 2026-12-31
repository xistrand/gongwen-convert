# Project Goals

> 项目及各子模块的量化成功定义。每条目标必须包含带日期的基线、目标值、测量方式和底线护栏。

## G1. 排版引擎（OOXML 直写）：公文硬规范一次合规率
- **Metric（指标）：** 默认「标准公文（国标默认）」预设下，覆盖 A4 幅面（210mm×297mm）、天头 37mm±1mm / 订口 28mm±1mm、版心 156mm×225mm、22 行×28 字网格、2 号方正小标宋标题、3 号仿宋正文、Times New Roman 数字、四级序数字体、段首小标题同行正文自动切回仿宋、附件说明、落款及 4 号半角宋体一字线单右双左页码的标准测试集通过率。
- **Baseline（基线）：** TBD（优化前先实测） (measured: 2026-12-31)
- **Target（目标）：** OOXML 自动化断言通过率 = 100%；在目标版本 WPS 打开并导出 PDF 抽检，版心误差 ≤ ±1mm、标准正文页 22 行×28 字偏差 = 0。
- **Guardrail（护栏）：** 严禁调用本机 WPS/Word COM 接口（守住 P2）；目标 WPS 打开输出 `.docx` 触发“文件损坏/需要修复”弹窗次数 = 0；内置「标准公文（国标默认）」预设保持只读锁定。
- **Measurement（测量方式）：** `python3 tests/verify_ooxml_spec.py --fixtures tests/fixtures/standard/ --out tmp/out/`（无 Python 环境可运行 `npm run test:smoke` 做基础转换冒烟）

## G2. 内容安全与可审计模块：纯格式零篡改与纠偏留痕覆盖率
- **Metric（指标）：** 纯格式通道下的正文有效字符变动数；以及用户显式选择纠偏通道时，独立对照副本对字符级改动的记录覆盖率。
- **Baseline（基线）：** TBD（优化前先实测） (measured: 2026-12-31)
- **Target（目标）：** 纯格式通道正文有效字符篡改数 = 0；纠偏通道字符级改动在独立副本中的留痕覆盖率 = 100%。
- **Guardrail（护栏）：** 原文件被就地覆写次数 = 0；纯格式通道静默改字次数 = 0；纠偏确认弹窗次数 ≤ 1 次全局二选一（守住 P1 与 P3）。
- **Measurement（测量方式）：** `python3 tests/verify_text_integrity.py --mode both --fixtures tests/fixtures/`

## G3. 复杂度预检与双轨兜底模块：脏元素召回率与单/双轨分流准确率
- **Metric（指标）：** 含批注、脚注/尾注、浮动文本框、复杂合并单元格表格、网页复制隐藏底纹的脏文档预检召回率；纯净文档误报率。
- **Baseline（基线）：** TBD（优化前先实测） (measured: 2026-12-31)
- **Target（目标）：** 脏元素测试集预检召回率 ≥ 98%，命中时 100% 并行产出“洁净重建版 + 原位保留版”及逐项差异说明；纯净正文测试集误报率 = 0%。
- **Guardrail（护栏）：** 命中脏元素时静默丢弃元素且未在差异说明中提示的次数 = 0；洁净重建版 100% 满足 G1；原位保留版损坏率 = 0%（守住 P5）。
- **Measurement（测量方式）：** `python3 tests/verify_dual_track.py --dirty-set tests/fixtures/dirty/ --clean-set tests/fixtures/clean/`

## G4. 交互与性能：极速零配置体验与转换耗时
- **Metric（指标）：** 纯净文档前置配置步数；单份 20 页文档 P95 转换耗时；批量 20 份总耗时。
- **Baseline（基线）：** TBD（优化前先实测） (measured: 2026-12-31)
- **Target（目标）：** 前置配置步数 = 0（默认直接套用当前常用预设）；单文件 P95 ≤ 1.5s（双轨 ≤ 3.0s）；批量 20 份 ≤ 15s。
- **Guardrail（护栏）：** 主界面严禁出现前置必填表单、14 种版头切换或 7 种用纸选择向导（守住 P1）；格式详情与自定义预设收纳于次级抽屉；UI 主线程阻塞 ≤ 100ms。
- **Measurement（测量方式）：** `python3 tests/bench_convert.py --sample tests/fixtures/bench_20pages.docx --runs 30 --batch 20`

## G5. Win7–Win11 全系客户端运行时（64位/32位）：离线可用性、冷启动速度与资源边界
- **Metric（指标）：** 断网、无管理员权限、未装 WebView2 的 Win7 SP1 / Win10 / Win11（x64 与 ia32）环境冷启动成功率、可交互耗时、离线分发体积。
- **Baseline（基线）：** TBD（优化前先实测） (measured: 2026-12-31)
- **Target（目标）：** 冷启动成功率 = 100%；Win7 冷启动耗时 ≤ 3.5s；完整离线分发体积 ≤ 150MB（内置 3 款公文字体时放宽至 ≤ 170MB）。
- **Guardrail（护栏）：** 后台静默出站网络请求数 = 0（缺失字体下载链接仅在用户主动点击时由系统浏览器打开）；日常启动与临时加载字体触发 UAC 次数 = 0（仅用户主动点击“永久安装到系统”时触发一次显式 UAC）；空闲内存 ≤ 250MB、峰值内存 ≤ 500MB（守住 P4）。
- **Measurement（测量方式）：** `powershell -ExecutionPolicy Bypass -File tests/measure_win7_runtime.ps1 -ExePath ".\release\win-unpacked\公文转换.exe" -Runs 5`
