# 预置数据

`gipldata.c` 是随 Windows 8.1 / Windows Phone 8.1 应用分发的 UTF-8 文本资源，不参与 C 编译。更新预置内容时替换此文件即可。

两端入口依次加载 `js/cDataParser.js`、`js/dataStore.js`，启动时调用 `Gipool.Data.loadPackaged()`。成功后完整数据位于 `Gipool.Data.current`，读取或解析错误位于 `Gipool.Data.error`；失败后可再次调用加载方法重试。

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

未来下载 `.c` 文本后可调用 `Gipool.CDataParser.parse(text)`，返回相同结构；该函数不修改当前数据，也不执行网络或磁盘操作。当前尚未实现在线更新或 JSON 缓存。

`js/queries.js` 为显示层建立角色 ID 索引与 UP 历史，提供卡池筛选、角色筛选及复刻排行；`js/panels.js` 在四个栏目的 `ready` 阶段读取当前数据，生成列表并绑定交互。使用 DOM 节点和 `textContent` 显示数据，不拼接动态 HTML。角色详情在当前栏目内展开，返回时保留筛选和滚动位置。

Phone 首页通过 `Windows.Phone.UI.Input.HardwareButtons.backpressed` 处理物理返回键：仅当前选中的 Pivot 栏目有展开的角色详情时，调用与“返回列表”按钮相同的操作并设置 `event.handled = true`。普通列表、主页或其他隐藏栏目的详情不拦截返回；首页卸载时移除监听。Windows 桌面端不注册此 Phone 事件。

查询索引按数据对象复用。手机端只初始化当前 Pivot 栏目，切走暂停渲染、回来继续；卸载页面会取消渲染。列表与角色历史每页显示 12 条，通过“加载更多”继续；每批至多创建 3 条，约 6ms 时间预算，批次之间通过定时器让出 UI 线程。搜索输入防抖 180ms。`uiWork.js` 统一管理分页、任务生命周期和顶部无确定进度的系统 Modern UI 小点进度条，不遮挡触摸。单个卡片构建或浏览器布局仍可能超出时间预算，真实流畅度需要手机实测。

卡池总览按大版本（例如 `7.x`、`6.x`）筛选，选项从数据中提取并按数值降序排列，默认选择最大的大版本，不提供全部版本或小版本选项。角色查询在元素为“请选择”时，仍允许通过精确中文名、精确英文名（忽略首尾空格和大小写）、有效角色 ID 或具体英文名长度查询；仅中文名长度或模糊名称不能单独解除元素限制。已有的名称、ID、元素与长度条件取交集。ID 输入也更新列表，按钮或回车仍可直接打开有效 ID 的详情。清除筛选后恢复空状态。

卡池时刻未包含在源表中，显示层按设备本地时间估算：上半开始 11:00、结束 18:00，下半开始 18:00、结束 15:00，加场开始 18:00、结束 00:00；集录按对应上/下半规则处理。未来卡池会显示在历史中，但不影响当前复刻排行。实际服务器时区和特殊开关服时间需以官方公告为准。

在仓库根目录执行 `node tests/data.test.js`，可验证实际数据解析、异常输入，以及使用 Windows Storage 替身的加载流程。真实 WinRT 文件读取仍需在目标平台验证。

执行 `node tests/panels.test.js` 可验证筛选与排行查询，以及使用轻量 DOM 替身的四栏目渲染、详情返回、角色 ID 查询和冷笑话交互。该检查不验证 WinJS 控件布局、触摸行为或目标设备渲染效果。

执行 `node tests/uiWork.test.js` 检查分批、分页、暂停恢复、旧任务取消及进度条计数；执行 `node tests/worker.test.js` 使用 Node 后台线程运行真实解析脚本，验证 Worker 消息、错误、重试和终止。目标平台的浏览器 Worker API 和原生动画仍需真机验证。
