# 预置数据

`gipldata.c` 是随 Windows 8.1 / Windows Phone 8.1 应用分发的 UTF-8 文本资源，不参与 C 编译。更新预置内容时替换此文件即可。

两端入口加载 `js/cDataParser.js`、`js/dataStore.js` 和 `js/dataUpdater.js`。`Gipool.Data.loadPackaged()` 为兼容现有调用保留名称，实际优先加载并解析 `localFolder/gipldata-cache.c`，缓存不存在或无效时读取包内数据。成功后完整数据位于 `Gipool.Data.current`，来源位于 `source`（`packaged`、`cache` 或 `online`）；本地加载错误位于 `error`，失败后可重试。

应用先显示导航框架，再由栏目异步请求预置数据。支持 Web Worker 时，`dataStore.js` 使用包内 `dataWorker.js` 在后台线程解析 C 文本；Worker 会在成功、失败或超时后终止。Worker 不可用的环境使用同步解析作为兼容路径。Worker 创建或执行失败会报告加载错误，不静默在 UI 线程重跑。

```js
Gipool.Data.loadPackaged().then(function (data) {
    // data.schemaVersion === 1
    // data.chars: { id, cn, en, vision, attrib }[]
    // data.pools: { up5, up4, weapon, major, minor, half, sy, sm, sd, ey, em, ed }[]
    // data.jokes: { q, a }[]
});
```

`attrib` 等数值字段为数字；`FSD` 在卡池列表中转换为 `null`；未填充的 `{0}` 列表保留为 `[0]`。角色 ID 与数组下标没有对应关系，排除条目也予以保留，由显示层过滤 `attrib === 256`。

解析器根据 `Label WISHPOOL_START/END`、`CHARMAP_START/END`、`JOKEMAP_START/END` 定位数据。支持当前表中的初始化列表、`CNJK`、`MAKE_ROLE_META_P`、`UINT_MAX`、`ROLE_TYPE_EXCLUDED`、注释及 C 字符串转义；不执行源文件，不实现通用 C 预处理或任意表达式。带前导零的日期按十进制读取。武器映射表暂不导出，但保留卡池中的 `weapon` 列表。

应用框架启动后调用一次 `Gipool.Updater.start()`，从 `https://raw.githubusercontent.com/bingtangxh/gipool/main/gipldata.c` 异步下载（20 秒超时、最多 2Mi 个文本字符）。下载后通过相同 Worker 解析，成功后先写 `localFolder/gipldata-cache.tmp`，完整写入后重命名替换 `gipldata-cache.c`，最后整体提交内存数据并通知页面。缓存采用原始 UTF-8 C 文本，下次启动重新解析校验，不额外持久化 JSON。下载、解析、写入或重命名失败均保留旧缓存与当前数据；缓存无效则回退包内资源。

`Gipool.Updater.check()` 可再次检查；同时请求会合并，失败会返回 `{updated: false, error}` 并更新状态，不产生未处理的 Promise 拒绝。`Gipool.Data.updateState` 为 `idle/checking/updated/unchanged/failed`，具体在线更新错误位于 `updateError`。`onChanged(callback)` 和 `onUpdateState(callback)` 返回取消订阅函数。数据内容相同则保存缓存但不重新渲染。首页显示来源及更新状态，下载与渲染共用顶部进度动画。

提交新快照后，各栏目取消旧渲染并重新绑定，新数据替换旧数据；保留可用的筛选值，正在查看的角色详情按角色 ID 重开。隐藏栏目延迟至重新选中才渲染；页面卸载取消订阅。加载更多数量和原滚动位置不跨在线刷新保留。此机制不依赖导航到另一个页面或重新加载脚本。

`js/queries.js` 为显示层建立角色 ID 索引与 UP 历史，提供卡池筛选、角色筛选及复刻排行；`js/panels.js` 在四个栏目的 `ready` 阶段读取当前数据，生成列表并绑定交互。使用 DOM 节点和 `textContent` 显示数据，不拼接动态 HTML。角色详情在当前栏目内展开，返回时保留筛选和滚动位置。

Phone 首页通过 `Windows.Phone.UI.Input.HardwareButtons.backpressed` 处理物理返回键：仅当前选中的 Pivot 栏目有展开的角色详情时，调用与“返回列表”按钮相同的操作并设置 `event.handled = true`。普通列表、主页或其他隐藏栏目的详情不拦截返回；首页卸载时移除监听。Windows 桌面端不注册此 Phone 事件。

查询索引按数据对象复用。手机端只初始化当前 Pivot 栏目，切走暂停渲染、回来继续；卸载页面会取消渲染。卡池总览自动分批显示当前筛选的全部结果，不显示“加载更多”；其余列表与角色历史每页显示 12 条，通过“加载更多”继续。每批至多创建 3 条，约 6ms 时间预算，批次之间通过定时器让出 UI 线程。搜索输入防抖 180ms。`uiWork.js` 统一管理分页、任务生命周期和顶部无确定进度的系统 Modern UI 小点进度条，不遮挡触摸。单个卡片构建或浏览器布局仍可能超出时间预算，真实流畅度需要手机实测。

卡池总览最上方的“仅查看进行中的卡池”勾选时，大版本和祈愿类型重置为最新大版本和全部祈愿，并隐藏；实际查询跨大版本匹配所有进行中卡池。取消勾选后恢复显示这两个默认筛选项。

进行中查询在预先按开始时间降序整理的卡池中从新向旧扫描，遇到第一个已结束卡池即停止，只纳入已开始且四星信息不含 FSD/null 的卡池；集录/溯光的 `[0]` 表示无四星 UP，不是未公布。扫描区间内，四星已公布但未开始的卡池达到 2 期，或全部未开始卡池达到 5 期时，卡池总览显示黄色的系统时间可能过早提示。提示不受大版本及祈愿类型筛选影响。

`half` 为 `20` 或 `MIXED_POOL_PREVIEW` 时表示集录/溯光预告，统一解析为数字 `20`。该记录允许使用零等日期占位值；显示层忽略占位日期，显示“期次待定／起止日期待公布”。预告在总览筛选结果与角色 UP 历史中排在所有日期已明确的卡池之前；仍遵守大版本、祈愿类型筛选。预告不参与进行中查询、未开始卡池的系统时间异常计数或最近 UP/复刻天数计算。普通卡池仍按真实日历日期校验。

角色结果按 ID 从大到小显示。无任何筛选条件时只显示最新 6 位可查询角色，不提供“加载更多”；选择神之眼类型或英文名长度后才启用每页 12 条的分页。单独名称搜索显示匹配结果的前 12 位，不提供“加载更多”。只有中文名长度时仍提示补充神之眼类型或英文名长度。第四个栏目的标题为“大风机关”。

卡池总览按大版本（例如 `7.x`、`6.x`）筛选，选项从数据中提取并按数值降序排列，默认选择最大的大版本，不提供全部版本或小版本选项。角色名称非空时隐藏神之眼类型、中文名长度和英文名长度，并重置为“请选择／不限／不限”；此时按中英文名称子串匹配。角色名称清空后显示三个下拉菜单：有元素或具体英文名长度时按条件组合查询，只有中文名长度时仍需选择元素。页面不提供独立角色 ID 输入框。

卡池时刻未包含在源表中，显示层按设备本地时间估算：上半开始 11:00、结束 18:00，下半开始 18:00、结束 15:00，加场开始 18:00、结束 00:00；集录按对应上/下半规则处理。未来卡池会显示在历史中，但不影响当前复刻排行。实际服务器时区和特殊开关服时间需以官方公告为准。

在仓库根目录执行 `node tests/data.test.js`，可验证实际数据解析、异常输入，以及使用 Windows Storage 替身的加载流程。真实 WinRT 文件读取仍需在目标平台验证。

执行 `node tests/panels.test.js` 可验证筛选与排行查询，以及使用轻量 DOM 替身的四栏目渲染、详情返回、角色 ID 查询和冷笑话交互。该检查不验证 WinJS 控件布局、触摸行为或目标设备渲染效果。

执行 `node tests/uiWork.test.js` 检查分批、分页、暂停恢复、旧任务取消及进度条计数；执行 `node tests/worker.test.js` 使用 Node 后台线程运行真实解析脚本，验证 Worker 消息、错误、重试和终止。目标平台的浏览器 Worker API 和原生动画仍需真机验证。

执行 `node tests/update.test.js` 检查缓存优先、坏缓存回退、更新合并、保存和通知、内容相同不刷新，以及网络、HTTP、超时、解析、写入和重命名失败时保留旧数据；这些测试使用 Storage 与 XHR 替身。旧设备的 GitHub HTTPS/TLS、联网权限及 Storage 重命名仍需目标系统实测。
