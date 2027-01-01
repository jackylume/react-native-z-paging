# 从 1.x 迁移到 2.0.0

[快速开始](../README.md) · [API 手册](api.md) · [验证记录](verification.md)

## 先检查这些行为

| 1.x 用法                                             | 2.0.0 行为                                                        | 迁移建议                                                                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `await reload()` 等得到 `void`，靠 UI 感知错误       | 请求与完成方法返回 `Promise<{ totalList, noMore }>`，失败默认拒绝 | 更新显式的 `Promise<void>` 类型，使用 `try/catch`，希望仅由列表展示错误时可以设 `callNetworkReject={false}` |
| `reload()` 期间保留原数据                            | 默认清空并回顶。用户手势下拉仍保留原列表至成功                    | 阅读位置重要时，同时关闭 `autoCleanListWhenReload` 和 `autoScrollToTopWhenReload`                           |
| `cacheKey` 命中直接恢复已加载的所有页                | 默认回显第一页并重新查询                                          | 需要原行为时设置 `cacheMode="restore"`。要每次刷新都更新首屏时选 `always`                                   |
| `PageParams` 只有页码和条数                          | 增加 `from`、`lastItem`                                           | 只把接口需要的字段转发到后端。精确匹配参数的测试也要按新结构调整                                            |
| `refreshToPage(5)` 成功后即使只得到三页也记录第 5 页 | 以实际数据长度回算页码。按总数返回时会裁剪多余项                  | 让后端接受放大的条数，按 `getState().pageNo` 获取目前进度                                                   |
| 空页统一结束                                         | 显式还有更多的空页保留手动入口，暂停自动追加                      | 需要直接结束时返回空数组或 `{ list: [], noMore: true }`                                                     |
| `renderRefresh` 处理四种状态                         | 新增 `complete` 成功停留状态                                      | 补齐穷举分支。设置 `refreshCompleteDelay` 或提供 `renderRefreshComplete` 才有可见的停留时间                 |
| 聊天输入区用外部键盘避让                             | 组件默认按键盘遮挡区调整                                          | 移除重复避让，或设置 `autoAdjustPositionWhenChat={false}`                                                   |
| 瀑布流必须提供 `getItemHeight`                       | 可自动测量，也可沿用固定计算                                      | 保留精确高度计算能减少重排。未知高度时设置接近真实值的 `estimatedItemHeight`                                |

既有 `query`、`localData`、`onQuery` 和双参数的旧式手动完成方式都可以继续使用。升级版本不会替你持久化内存数据。仍可直接使用 React 19 和 React Native，不需要为组件库安装额外的运行时包。

### 集中保留旧默认行为

```tsx
import type { ReactNode } from 'react';
import { ZPagingProvider } from 'react-native-z-paging';

export function ExistingScreens({ children }: { children: ReactNode }) {
  return (
    <ZPagingProvider
      value={{
        cacheMode: 'restore',
        autoCleanListWhenReload: false,
        autoScrollToTopWhenReload: false,
        callNetworkReject: false,
      }}
    >
      {children}
    </ZPagingProvider>
  );
}
```

这个配置保留了上表中的缓存、清空、回顶与失败处理策略。Promise 的返回类型、范围刷新和空页判断仍按 2.0 执行。

### 处理查询条件切换

旧式两参数 `onQuery` 的异步工作要完整返回。新代码优先用第三个参数 `done`。它绑定到当前请求，遇到快速切换、卸载和重复完成时会忽略过期结果。不要在独立定时器或外部订阅里读取当前 ref 完成旧任务。

```tsx
import { Text } from 'react-native';
import { ZPaging } from 'react-native-z-paging';

type Book = { id: string; title: string };
type Search = (term: string, page: number, size: number) => Promise<Book[]>;

export function Results({ term, search }: { term: string; search: Search }) {
  return (
    <ZPaging<Book>
      queryKey={[term]}
      onQuery={async (page, size, done) => {
        const items = await search(term, page, size);
        await done.complete(items);
      }}
      renderItem={({ item }) => <Text>{item.title}</Text>}
    />
  );
}
```

## 对照 z-paging v2.8.8

本次按业务能力对照上游，包版本独立编号。React Native 采用组件属性、回调和 ref，不能直接粘贴 Vue 模板。

| 上游场景                                                                                                                   | React Native 2.0.0 对应能力                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [数据和布局](https://z-paging.zxlee.cn/api/props/common.html)                                                              | `query`、`onQuery`、`fetch`、`localData`，请求来源、游标、拦截器、延迟、合并与数据键。`v-model` 对应 `onListChange` 与 ref 编辑方法。 |
| [手动方法](https://z-paging.zxlee.cn/api/methods/main.html)                                                                | 重载、范围刷新、五种 `complete` 系列方法、本地切片、重试、清空、头部插入、获取版本和缓存更新。                                        |
| [重载](https://z-paging.zxlee.cn/api/props/reload.html)与[底部加载](https://z-paging.zxlee.cn/api/props/loading-more.html) | 清空、回顶、刷新头、追加提示、手动按钮、自动触底开关、补满首屏和短列表提示规则。                                                      |
| [刷新手势](https://z-paging.zxlee.cn/api/props/refresher.html)                                                             | 原生或自定义下拉、角度、阻尼、振动、手动结束、刷新时间、完成停留和二楼。图片、动效和背景可交给渲染函数。                              |
| [插槽](https://z-paging.zxlee.cn/api/slot/main.html)与[事件](https://z-paging.zxlee.cn/api/events/main.html)               | 四边固定区域、滚动头尾、骨架屏、错误和空态、回顶、加载与刷新状态、滚动与触摸方向、可见区和键盘事件。                                  |
| [聊天记录](https://z-paging.zxlee.cn/api/props/chat-record-mode.html)                                                      | 反向列表、历史追加、即时单条或批量消息、输入区与键盘避让、键盘监听和聊天专用状态。                                                    |
| [虚拟列表](https://z-paging.zxlee.cn/api/props/virtual-list.html)                                                          | 普通列表使用 FlatList，网格使用 `numColumns`。瀑布流使用最短列布局、动态测量和按列查找窗口，支持增删改和重新测量。                    |
| [返回顶部](https://z-paging.zxlee.cn/api/props/back-to-top.html)与位置控制                                                 | 自定义按钮、点击拦截、按偏移、键、节点距离、索引和横纵轴定位。                                                                        |
| 页面与多列表                                                                                                               | `usePageScroll` 转发外层页面滚动，`layoutOnly` 组合布局，`refresherOnly` 独立下拉，`ZPagingTabs` 共享吸顶头部并保留各页进度。         |
| 全局与缓存                                                                                                                 | `ZPagingProvider`、简体/繁体/英文、系统语言和主题、请求响应拦截、内存或外接存储。                                                     |

## 平台边界

- Vue 的双向绑定、实例自动注入、全局事件总线用显式回调、Provider 和 ref 代替。头尾占位、左右宽度、固定区域尺寸随 React Native 布局变化，无需调用 `updatePageScrollTopHeight`、`updatePageScrollBottomHeight`、`updateLeftAndRightWidth` 或 `updateFixedLayout`。安全区由应用外层的 SafeAreaView 管理。
- 需要定位原生节点时，用 `measureInWindow` 测量相对容器的距离，再传给 `scrollIntoViewByNodeTop`。不绑定 nvue 的 `scrollIntoViewByView`、`setListSpecialEffects` 或 `setSpecialEffects`。WXS、微信小程序生命周期、nvue 专有列表渲染和 CSS 隔离没有直接移植。
- 内部普通列表和瀑布流适合长列表。外层 `usePageScroll` 使用非虚拟行，只适合较短页面。聊天和瀑布流各自使用独立的纵向列表。原生操作系统决定部分动画时长和键盘行为，建议在目标设备测试。
