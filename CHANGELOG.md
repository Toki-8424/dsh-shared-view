# 版本记录 · Changelog

## v1.2.0 · 2026-12-28

新增层级、控件类型、名称和父标注。桌面示例中的三个「确认」可分清页面、弹窗和弹窗内菜单。关掉菜单和弹窗，旧框隐藏，意见及选区预览保留。图片按原图像素记录位置，超出画面或落在留白的选区需重画。可按原批次、原编号追问。

小框编号移到框外，统一带留白图片上的用户选区和助手回指坐标。过期位置显示历史提示，指定追问不再附加新页面的站点信息。

嵌入网站仍受沙箱限制，无法读取内部按钮。动态网页与系统弹窗建议先截图、打码、粘贴，再手动选层。侧聊用模拟消息验证，未向真实模型提交。

Layer-aware annotations, original image coordinates, parent regions and follow-ups tied to the original batch and item.

## v1.1.0 · 2026-12-28

窄侧栏使用可换行工具栏和矢量图标。直接拖入图片，切换三档画面高度，标注时也能缩放。支持撤销、重做和组合键批量发送。修正桌面安装说明。

修复标注遮罩拦截网页操作、缩略图难以核对和透明主题透底。点击附图可展开核对。桌面实测连续 10 条标注、撤销重做与预览。69 项自动化测试通过。

可手动保存本机会话文字。恢复后需核对，发送后副本保留，需手动清除。刷新仍会丢失未保存的意见、图片和坐标。已有框暂不支持拖动，跨域网页需用截图标注。真实麦克风和模型收发未验。

Compact tools, image drop, adjustable canvas height, undo and redo, and optional local text recovery.

## v1.0.0 · 2026-12-28

首个公开版本。支持 DSH 全局点选、框选、箭头、画笔、图片粘贴、语音入口、批量提交和独立侧对话。助手可在右侧展示示意地图、建议网址、缩放、平移和标注。公开包使用通用示例和独立包名。

实机验证了跨栏连续标注、草稿保留和地图回指。自动化覆盖粘贴、录音和侧对话模拟。真实麦克风及模型图文收发未完成端到端验收。刷新会清空草稿。网页内层元素无法直接读取。

Initial public build with batch annotations, clipboard images, local voice support and assistant-guided viewing. Save drafts before reloading.
