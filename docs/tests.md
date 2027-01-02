# 2.0.1 测试指南

## 对照范围

以 [z-paging 2.8.8 的普通示例目录](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/index/list.js)为基准，另核对[主分支快照](https://github.com/SmileZXLee/uni-z-paging/tree/d4868a5b11d22cda9643e1653eeb8f38b487131b)。在这两个公开源码树中没有找到可逐项复跑的自动化断言套件，因此按示例的业务行为建立回归测试。

发布版 28 个普通示例中，26 个有可直接对照的业务场景，2 个涉及 Vue 特有写法。2.0.0 审计标记的 6 个“缺专项”和 9 个“部分”均已补入专项断言。主分支另有瀑布流和四边布局两个示例。首页、传统列表性能对照页和重复的 nvue 版本不另计数。表中同一个测试可以支持多个场景，示例数与用例数分开统计。

## 场景与断言

点击场景名可查阅当时的上游源码。第三列列出仓库内 `tests/<名称>.test.tsx` 的文件名。第二列记录旧版审计状态，最后一列描述当前验证内容。

| 上游示例                                                                                                                                                                                                         | 2.0.0 审计 | 组件测试                                 | 2.0.1 断言                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------- | ------------------------------------------------------------------------------------------ |
| [基础分页与切换查询](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/common-demo/common-demo.vue#L4)                                           | 主路径     | `ZPaging`、`data-boundaries`             | 首次查询、翻页、下拉、失败重试与切条件。重载清空开关的两种行为都有断言。                   |
| [自定义刷新和分页状态](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/custom-demo/custom-demo.vue#L15)                                        | 主路径     | `layouts`、`pull`、`presentation`        | 刷新头、完成提示、加载和错误插槽，手势阈值、阻尼、角度、取消、振动与复位。                 |
| [多 Tab 独立列表](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/swiper-demo/swiper-demo.vue#L11)                                             | 主路径     | `layouts`、`window`                      | 点击与横滑、懒加载、独立追加、切换后继续原页。                                             |
| [简化的多 Tab 模式](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/swiper-simplify-demo/swiper-simplify-demo.vue#L22)                         | 主路径     | `layouts`、`window`                      | 同一个 ZPagingTabs 承接简化用法，共用独立列表断言。                                        |
| [整页滚动](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/page-default-demo/page-default-demo.vue#L6)                                         | 部分       | `page-integration`                       | ScrollView 与 RefreshControl 组合刷新和追加。实测同一末端去重与短页追加后继续加载。        |
| [子组件内使用页面滚动](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/page-default-comp-demo/page-default-comp-demo.vue#L7)                   | 部分       | `page-integration`                       | 替换子组件后只向新 ref 转发滚动、刷新和触底，卸载后忽略旧响应。                            |
| [先取分类再触发首查](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/load-delay-demo/load-delay-demo.vue#L5)                                   | 主路径     | `ZPaging`、`lifecycle`                   | 关闭 auto 后首查、切换条件、手动查询和重新启用自动查询。                                   |
| [弹窗内局部滚动](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/popup-demo/popup-demo.vue#L10)                                                | 缺专项     | `page-integration`                       | 限高 Modal 打开才查，关闭后丢弃旧响应。重开仅首查一次，底层列表不受影响。                  |
| [深拉进入二楼](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/f2-demo/f2-demo.vue#L20)                                                        | 主路径     | `layouts`、`pull`                        | 短拉取消、普通刷新、二楼提示、外部接管、关闭后保留原列表。                                 |
| [内置虚拟列表](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/virtual-list-demo/virtual-list-demo.vue#L10)                                    | 部分       | `window`                                 | 单列按实际行高跨窗口滚动，增加行高、复测后返回首屏。                                       |
| [外部使用虚拟窗口数据](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/virtual-list-no-inner-demo/virtual-list-no-inner-demo.vue#L8)           | 部分       | `window`、`v2-interactions`              | 外部文本跟随 FlatList 的可见区变化，顶部占位归零及重复事件去重。                           |
| [Vue 虚拟列表兼容写法](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/virtual-list-compatibility-demo/virtual-list-compatibility-demo.vue#L8) | 平台差异   | `window`、`v2-layouts`                   | RN 以 FlatList 可见区、行渲染和点击回调验证等效行为。没有 Vue 兼容模板。                   |
| [虚拟列表叠加吸顶](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/virtual-list-sticky-demo/virtual-list-sticky-demo.vue#L18)                  | 缺专项     | `window`                                 | 变高行切换窗口及回到顶部时保留吸顶头部。原生流程验证吸顶后仍可点击。                       |
| [单列表内吸顶和重载](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/sticky-demo/sticky-demo.vue#L11)                                          | 缺专项     | `window`                                 | 使用 stickyHeaderIndices，刷新与切换筛选都不卸载筛选栏，禁用自动回顶时保留偏移。           |
| [保留页数据的吸顶切换](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/sticky-swiper-demo/sticky-swiper-demo.vue#L63)                          | 部分       | `window`、`layouts`                      | 共享头部收起、重新测量、切换、仅刷新当前页和恢复历史进度。                                 |
| [外层驱动当前 Tab 刷新和追加](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/sticky-swiper-next-demo/sticky-swiper-next-demo.vue#L47)         | 缺专项     | `page-integration`                       | 外层向当前子列表分发刷新和触底，以 key 重挂载控制切回首查，验证旧响应隔离。                |
| [显示上次成功更新时间](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/show-update-time-demo/show-update-time-demo.vue#L5)                     | 主路径     | `cache`、`controls`                      | 恢复上次成功时间，失败不覆盖，时间与列表缓存独立。                                         |
| [自定义导航栏](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/custom-nav-demo/custom-nav-demo.vue#L8)                                         | 部分       | `page-integration`、`controls`           | 改变导航栏、安全区和内容起点，按新值定位双列行。固定区重载后保留。                         |
| [聊天历史与键盘](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/chat-history-demo/chat-history-demo.vue#L10)                                  | 部分       | `chat`、`controls`                       | 反向加载、历史与新消息并发、键盘补偿、晚到测量、重绑清理与触摸收起。                       |
| [聊天逐字回复](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/chat-history-stream-demo/chat-history-stream-demo.vue#L115)                     | 缺专项     | `chat`                                   | 占位后分段改写同一条，插入其他消息后按稳定 ID 继续更新。验证不重复、不跳回底部。           |
| [长聊天记录与动态行高](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/chat-history-virtual-demo/chat-history-virtual-demo.vue#L13)            | 缺专项     | `chat`、`window`                         | 千条反向列表跨窗口、插入后按键定位并返回最新。原生端验证行变高后点击同一坐标仍选中原消息。 |
| [运行中切换语言](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/i18n-demo/i18n-demo.vue#L7)                                                   | 主路径     | `presentation`、`v2-layouts`             | 简繁英、系统语言回退、局部覆盖与跟随系统深浅色，切换时保留数据。                           |
| [自定义回顶控件](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/custom-back-to-top-demo/custom-back-to-top-demo.vue#L11)                      | 部分       | `window`、`presentation`                 | 滚动进度、拦截和放行、阈值、图片、无障碍标签、距离与动画开关。                             |
| [封装复用分页组件](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/my-paging-demo/my-paging-demo.vue#L5)                                       | 部分       | `page-integration`                       | 业务封装透传 ref、全局配置、手动完成、错误重试与重载。                                     |
| [快速切换时保持数据一致](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/consistency-demo/consistency-demo.vue#L9)                             | 主路径     | `controls`、`v2-data`、`data-boundaries` | 换键、乱序、并发合并、旧请求、迟到完成与卸载。                                             |
| [Vue 按名称自动绑定](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/minimalism-demo/minimalism-demo.vue#L6)                                   | 平台差异   | `ZPaging`、`controls`                    | RN 显式传 query 或 onQuery，验证首查与结果绑定。没有 Vue 实例按名注入。                    |
| [通过 fetch 和参数加载](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/minimalism-fetch-demo/minimalism-fetch-demo.vue#L7)                    | 主路径     | `v2-data`                                | fetch 参数、请求和响应拦截、游标与追加。                                                   |
| [内置列表渲染与行点击](https://github.com/SmileZXLee/uni-z-paging/blob/c43de74307a23f00d1066065c72ee6c86297e2fa/demo/z-paging-demo/pages/inner-list-demo/inner-list-demo.vue#L12)                                | 主路径     | `ZPaging`、`v2-layouts`                  | 逐行渲染、追加与点击传出的项目和索引。                                                     |
| [双列虚拟瀑布流](https://github.com/SmileZXLee/uni-z-paging/blob/d4868a5b11d22cda9643e1653eeb8f38b487131b/demo/z-paging-demo/pages/virtual-list-waterfall-demo/virtual-list-waterfall-demo.vue#L24)              | 主分支新增 | `layouts`、`window`、`v2-interactions`   | 双列最短列布局、动态容器宽度、同帧测量作废、增删改和万条窗口裁剪。                         |
| [四边基础布局](https://github.com/SmileZXLee/uni-z-paging/blob/d4868a5b11d22cda9643e1653eeb8f38b487131b/demo/z-paging-demo/pages/layout-demo/layout-demo.vue#L6)                                                 | 主分支新增 | `v2-layouts`                             | 四边区域和正文均可见，纯布局没有分页请求。                                                 |

### 两种 Tab 用法

- `ZPagingTabs` 默认保留已访问页。测试检查非活动页不会因为触底追加，切回后可以从原页码继续。
- 外层分发方案由业务维护当前页，只挂载一个带 `key` 的子列表。更换 `key` 表示丢弃旧分页。组件测试验证旧响应无法修改新页，切回从第一页开始。这个组合没有改变 `ZPagingTabs` 的默认行为。

### 数据、事件与方法

- `tests/cache.test.tsx` 在内存和存储适配器上验证第 21 份快照淘汰、同键重写顺序、按名称清除、失败恢复和延迟读取。
- `tests/data-boundaries.test.tsx` 覆盖 `delay` 优先于 `minDelay`、取消、失败重载、手动切片、无效响应和参数范围。主动重载使用 `autoCleanListWhenReload` 决定是否保留原列表。RN 没有单独的 `autoCleanListWhenReloadError`。
- `ZPagingRef` 的 42 个方法均有直接调用。`pageReachBottom`、`completeByKey`、`completeByError` 在 `page-integration` 中验证，`addKeyboardHeightChangeListener` 在 `chat` 中验证，`updateCustomRefresherHeight` 在 `pull` 中验证。调用次数不能代替结果断言。
- `tests/public.types.tsx` 检查类型推断和互斥数据源。`pnpm typecheck` 会检查该文件。

## 本地执行

在仓库根目录安装依赖。`pnpm test` 运行 iOS 配置，`pnpm test:android` 运行 Android 配置。两端共享同一套用例。单文件可用 `pnpm test tests/chat.test.tsx`。

`pnpm check` 执行格式、Lint、类型、双端覆盖率和构建。`pnpm coverage` 使用 Vitest V8 统计 `src` 下的 TypeScript 源文件，分别生成 `coverage/ios/index.html`、`coverage/android/index.html`，再用 Vitest 合并两个平台的执行数据到 `coverage/combined/index.html`。合并步骤只读报告，不重新执行用例。测试输出中的合计次数含两次平台执行。

| 覆盖率最低要求 |   行 | 函数 | 语句 | 分支 |
| -------------- | ---: | ---: | ---: | ---: |
| 每个平台       |  97% |  97% |  96% |  94% |
| 双端合并       | 100% | 100% |  99% |  99% |

查看[本版本验证记录](verification.md)了解实际数值和剩余分支。

## 原生端到端测试

在仓库根目录执行 `pnpm test:e2e`。这是原生回归的唯一入口，Node.js 直接运行 `e2e/run.ts`。仓库通过开发依赖安装 [agent-device](https://github.com/callstack/agent-device) 0.22.23，`e2e/device.ts` 调用其公开 SDK。请使用 Node.js 22.18+，本次环境为 26.15.1。常规 `pnpm check` 不启动模拟器。

使用本地专用模拟器，保留系统默认输入法并确保点输入框时软键盘实际弹出。Android 设置 `testIme: false`。测试会修改示例清单、重启应用、旋转屏幕并在旋转场景结束时尝试恢复初始方向。Android 设备需从默认方向开始，部分平板和折叠屏默认横向。请勿对存放个人清单的应用副本执行。

### 安装示例

先启动模拟器，再按平台选择一条原生构建命令，安装 `com.example.zpaging`。Expo 会在缺少原生目录时生成原生项目。

```sh
pnpm install
pnpm build
pnpm --dir example install
pnpm --dir example exec expo run:android --variant release --device
# 或在装有 Xcode 和 iOS 模拟器的 Mac 上运行
pnpm --dir example exec expo run:ios --configuration Release --device
```

### 选择设备和场景

即使只启动了一台模拟器，也要同时指定平台和设备。以下命令在仓库根目录执行。将示例序列号或 UDID 替换成已安装示例的设备标识。

```sh
# Android
adb devices
E2E_PLATFORM=android E2E_DEVICE=emulator-5554 pnpm test:e2e

# iOS
xcrun simctl list devices booted
E2E_PLATFORM=ios E2E_DEVICE='<模拟器 UDID>' pnpm test:e2e

# 在 Android 上只复测聊天和历史定位，输出到单独目录
E2E_PLATFORM=android E2E_DEVICE=emulator-5554 E2E_CASES=chat,history \
  E2E_OUTPUT="example/build/e2e/chat-$(date +%Y%m%d-%H%M%S)" pnpm test:e2e
```

`E2E_CASES` 可省略，默认在同一设备会话中按下表顺序串行运行全部场景。指定多个场景时用逗号分隔，仍按表中顺序执行。缺少设备标识、平台不受支持或场景名无效时，入口会报错退出。

| 场景名     | TypeScript 文件  | 原生检查                                                                                                       |
| ---------- | ---------------- | -------------------------------------------------------------------------------------------------------------- |
| `search`   | `e2e/details.ts` | 输入无匹配关键词，键盘打开时单击清空，恢复商品。                                                               |
| `chat`     | `e2e/details.ts` | 弹出软键盘、输入并发送、触摸消息收起键盘、向上翻至最早消息。                                                   |
| `history`  | `e2e/details.ts` | 定位长聊天，记录固定坐标下选中的消息。插入变高的流式回复，先选另一条，再点击原坐标核对编号，最后回到最新消息。 |
| `advanced` | `e2e/details.ts` | 弹窗关闭重开、跨屏滚动、吸顶栏点击、行高变化和回顶。                                                           |
| `rotation` | `e2e/details.ts` | 旋转后展开详情并打开弹窗，恢复方向后检查请求次数与列表状态。                                                   |
| `refresh`  | `e2e/lists.ts`   | 深拉进入二楼，关闭弹层后回到装备清单。                                                                         |
| `tabs`     | `e2e/lists.ts`   | 封面收起后通过横滑和点击切换排序，确认封面未重新出现在导航栏下方。                                             |
| `cache`    | `e2e/lists.ts`   | 修改清单后冷启动，检查勾选和条数，切换主题与语言，恢复示例数据。                                               |
| `page`     | `e2e/lists.ts`   | 外层页面下拉刷新与追加、纯刷新、万条列表中段和末尾定位、回顶。                                                 |
| `catalog`  | `e2e/lists.ts`   | 模拟请求失败后重试、普通列表到末页、回顶、瀑布流到末页。                                                       |

大屏首批商品不足一屏时，普通列表和整页流程会先点一次可见的加载按钮，再滚动并检查末尾商品。聊天流程在 Android 上检查输入焦点，在 iOS 上通过 SDK 检查软键盘的显示和收起。历史消息滚动到可见后再断言，以适应小屏和放大字号。

### 查看结果

默认输出目录为 `example/build/e2e/<平台>-<毫秒时间戳>/`。用 `E2E_OUTPUT` 指定其他路径时，每轮请选择独立目录，避免覆盖前一轮的证据。

每个场景结束后更新 `results.json`。顶层包含 `platform`、`device` 和 `results`，每条结果包含 `name`、`passed`、`durationMs`，失败时另有 `error`。步骤截图以 PNG 保存在同一目录。场景失败后会尝试保存 `failed-<场景名>.png` 并继续执行后续场景。全部通过时退出码为 0，任一场景失败时退出码为 1。

只有当驱动明确拒绝点击时，脚本才会在时限内重新定位。Android 启动时如果驱动明确报启动失败或读不到进程，会记录原因并重试打开一次。两种情况都会输出警告。业务断言失败会记入结果。

对照时记录系统构建号、机型模板、分辨率、字号和应用构建。遇到并发滚动超时，保留当时的证据，再用相同安装包、脚本和时限单独重跑该设备。系统弹窗遮挡或设备断开时，先恢复运行环境，再重跑完整流程。

### GitHub Actions 设备测试

在 Actions 的 [Mobile E2E](https://github.com/jackylume/react-native-z-paging/actions/workflows/mobile.yml) 页面选择 Run workflow，可手动运行任一级别。每组配置都运行上表的 10 个场景。

| 级别     | 自动触发             | Android | iOS | 合计 |
| -------- | -------------------- | ------: | --: | ---: |
| `quick`  | PR、推送到 main      |       1 |   1 |    2 |
| `compat` | 每周一北京时间 03:17 |      16 |  10 |   26 |
| `full`   | 推送 `v*` 版本标签   |      60 | 157 |  217 |

发布前可执行 `gh workflow run mobile.yml --ref main -f tier=full` 并检查结果。工作流只执行测试，不发布软件包。

快速测试使用 Pixel 6（API 35）和 iPhone 17（iOS 26.5）。每周测试覆盖 Android API 24～37、iOS 26.0、26.2、26.4、26.5、27.2，以及小屏、平板、折叠屏、大字号、深色和 16 KB 页。全量配置见 [Android](../e2e/ci/android.mjs) 和 [iOS](../e2e/ci/ios.mjs)。数量按机型、系统和设置的组合计算。

云端复用两份 Release 构建。Android 使用 x86_64 模拟器，本地原记录为 ARM64。iOS 使用 arm64 模拟器，允许同一主次版本的补丁差异，iPhone Duo 使用闭合外屏。机型或系统不匹配会报错。iOS 26.0 每批最多 3 台，其他版本每批最多 5 台，逐台创建并清理。

运行摘要列出设备 ID、实际系统、构建差异、通过数和失败场景。缺失或未跑完的设备会使检查失败。`summary-*` 保存汇总表 30 天，`e2e-*` 保存每台设备的环境记录、场景结果和失败截图 7 天。
