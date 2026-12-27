# Eva Shared View · 共享视窗

[English](README.en.md) · [下载插件](https://github.com/Toki-8424/dsh-shared-view/releases/latest) · [版本记录](CHANGELOG.md)

在 DeepSeek Harness 里圈出几处想讨论的地方，逐条写下意见，最后一起发到独立侧边对话。主输入框留给原来的工作。无需安装特定皮肤。

![实机地图局部。黄色是用户的框选，蓝色是 AI 的回指](https://raw.githubusercontent.com/Toki-8424/dsh-shared-view/v1.0.0/docs/map.png)

## 安装

打开 [Releases](https://github.com/Toki-8424/dsh-shared-view/releases)，下载对应版本的 `.tgz`。在 DSH 的插件管理页添加本地包。若界面只接受目录，请先解压并选择含 `package.json` 的 `package` 目录，安装后保留该目录。已有内部试用版的用户请先停用旧版，两者共享工具名。

已配置 `dsh` 命令的桌面用户也可以运行以下命令。其他配置请替换 `desktop`。

```sh
dsh plugin --profile desktop add https://github.com/Toki-8424/dsh-shared-view/releases/download/v1.0.0/dsh-shared-view-1.0.0.tgz
```

在插件管理页确认启用。若入口没有刷新，保存手头工作后重新打开 DSH。初版按 DSH 0.3.0-rc.5 与 0.4.0-rc.1 开发。第三方侧栏可能把入口收在「更多」中。

## 第一次标注

1. 点击会话顶栏「标注」或右侧开始页「共享视窗」。用示意地图试手，也可选择本机图片或打开 HTTPS 页面。
2. 粘贴截图时，先点画面或「粘贴图」，再按 Ctrl+V 或 ⌘V。单张上限 32 MB。
3. 框选第一处，在右侧输入说明。直接框选下一处，前一条自动暂存。按 Esc 退出框选。
4. 检查预览后点「统一发送」。侧对话继承已有会话上下文，沿用 DSH 的模型、权限与计费。可请助手用 `shared_view` 标出建议位置。手动接管后，点击恢复共享才会继续演示。

## 隐私与限制

移除附图后，提交的内容仍可能包含网址的域名和端口、标注坐标及说明。脚本授权针对当前加载，可能经历重定向。隐藏标签并不一定关闭网页，离开时可切回离线地图。语音处理位于 DSH 主机，远程使用时请核对主机所在位置。

普通 DSH 区域只生成简化布局，正文及输入值会被遮挡。本机图片选区保留原图文字，发送前请检查或移除附件。网页和外部图片不直接截取。网站可能禁止嵌入，脚本默认关闭，只在可信页面临时开启。初版不能识别跨域弹窗内部按钮，也不能替你点击网页。地图仅为离线示意。语音需要已就绪的本地 SenseVoice 和麦克风权限，也可以使用系统听写。

初版草稿只在页面内存中保留。刷新、升级、卸载或重启前请先保存必要内容。已发送信息由 DSH 侧会话管理。升级或回退时在插件管理页移除现有版本，安装目标发行包。初次安装可直接停用或移除。

## 贡献

使用 Node.js 22 运行 `node build.mjs`、`node --test *.test.js` 和 `npm pack --ignore-scripts`。发布前核对生成的 `client.js`。MIT 许可，独立社区项目。
