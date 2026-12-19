# Third-Party Notices

本项目（copilot-zh）是一个非官方的 GitHub Copilot 桌面版简体中文运行时汉化项目，与 GitHub, Inc. 无关。
本仓库不包含、不分发 GitHub Copilot 官方程序本体。

本项目的运行时注入架构、词典 schema、Rust 启动器、NSIS 安装器、构建脚本以及初始词典种子参考并使用了以下 MIT 许可的开源项目。各项目的版权与许可声明如下。

## Shimizu233/copilot-zh

- 来源：<https://github.com/Shimizu233/copilot-zh>
- 参考版本：0.4.5（适配上游 GitHub Copilot 1.8.0）
- 参考提交：`da0241ce5625baa9187411033a78c65a8324e504`（2026-12-16）
- 用途：运行时注入架构（CDP 注入、启动器、页面翻译器）、词典 schema 与 1.8.0 初始词典种子（`dict/zh-CN.json`）、Rust 隐藏启动器、NSIS 安装器、`scripts/build-release.ps1` 与下载校验脚本。
- 许可：MIT

```text
MIT License

Copyright (c) 2026 copilot-zh contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## a19353433291/copilot-zh

- 来源：<https://github.com/a19353433291/copilot-zh>
- 参考版本：0.10.2（字典包 `zh-CN-1.6.0.json`，适配 GitHub Copilot 1.6.0）
- 参考提交：`51debdd3f885987a4c0cfb32577ee5c753409174`（2026-11-16）
- 用途：从 `github.exe` 内嵌 brotli JS chunk 提取 UI 文案的启发式过滤思路、待翻译清单与合并流程、品牌保留名单，以及 1.6.0 字典包作为初始词典的补充种子（文本、正则与属性规则）。
- 许可：MIT

```text
MIT License

Copyright (c) 2026 copilot-zh contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## chengran123456/GitHub-ZH-CN-Patch

- 来源：<https://github.com/chengran123456/GitHub-ZH-CN-Patch>
- 参考提交：`f5eab7688dc39acfce5bfb584e57bdc2f90f31c2`（2026-11-16）
- 用途：轻量 CDP 注入与词典结构参考。
- 许可：MIT

```text
MIT License

Copyright (c) 2026 Kosto —— github-desktop/（GitHub Desktop 简体中文语言包）
Copyright (c) 2026 zhao818 —— github-copilot/（Copilot 桌面版中文注入器与词典）
Copyright (c) 2026 chengran123456 —— 本仓库的整理、文档、自检脚本、探针脚本与词条增补

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
