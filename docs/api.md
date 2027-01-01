# ZPaging 2.0.1 API 手册

[快速开始](../README.md) · [迁移与功能对照](migration-v2.md) · [验证记录](verification.md)

`ZPaging` 渲染列表，`ZPagingProvider` 统一配置，`ZPagingTabs` 管理多个列表的共享吸顶区域，`clearPagingCache` 清除缓存。所有公开类型都可从 `react-native-z-paging` 直接导入。普通列表请放在有界高度的容器里，例如 `<View style={{ flex: 1 }}>`。

## 1. 数据源与查询条件

每个实例选用一种数据源。`auto={false}` 时允许稍后调用 `setLocalPaging`，`layoutOnly` 和 `refresherOnly` 也可省略数据源。

| 入口                                              | 什么时候用                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------ |
| `query(params)`                                   | 推荐。同步返回 `PageResult<T>`，或异步返回其 Promise。组件接管异常与重试。     |
| `onQuery(pageNo, pageSize, done, from, lastItem)` | 手动完成。调用绑定当前请求的 `done`，可接入回调式接口。                        |
| `fetch(params)`                                   | 接口有统一外层结构时配合 `fetchParams` 和 `interceptor` 使用，可返回原始响应。 |
| `localData`                                       | 从只读数组按页切片。数组引用变化会重置进度，建议使用常量或 `useMemo`。         |

`PageParams<T>` 包含 `pageNo`、`pageSize`、`from` 和 `lastItem`。`QueryFrom` 的取值为 `initial`、`reload`、`refresh`、`user-pull-down`、`load-more`。`lastItem` 是本次操作前列表最后一项，无数据为 `null`。使用游标时只在追加请求读取它，建议写出 `<ZPaging<Order> … />` 以明确游标类型。向服务端发请求时按需挑选字段，避免把整条记录作为请求参数传出去。

| 参数                     | 默认值 | 作用                                                                                            |
| ------------------------ | ------ | ----------------------------------------------------------------------------------------------- |
| `auto`                   | `true` | 挂载后首查。关闭不影响进行中的请求和主动操作。未启动时触底不会触发首查。                        |
| `defaultPageNo`          | `1`    | 起始页，允许 0。                                                                                |
| `pageSize`               | `20`   | 正整数。扩大范围刷新时，本次请求的条数会增加。                                                  |
| `queryKey`               | 无     | 搜索、分类、排序、账号等组成的可 JSON 序列化数组。序列化结果变化后丢弃旧请求并重建列表。        |
| `dataKey`                | 无     | 绑定 `completeByKey` 的业务标识，变更时重置。未指定时比较 `queryKey`。                          |
| `concat`                 | `true` | 追加时拼接数据。关闭后仅展示最新一页，页码和远端累计条数继续前进。                              |
| `delay` / `minDelay`     | `0`    | 前者从响应到达后固定等待，后者保证从请求开始到状态提交的最短时长。正数 `delay` 优先，单位毫秒。 |
| `localPagingLoadingTime` | `0`    | 本地追加切片时额外等待的毫秒数。                                                                |
| `callNetworkReject`      | `true` | 失败时拒绝 Promise。关闭则返回当前快照，仍保留失败状态与重试入口。                              |

内联函数变化不会自动重查。`fetchParams` 的业务字段也要放进 `queryKey` 才会触发重查。相同数据源条件下，传入稳定的 `storage` 和 `localData` 引用。避免把循环引用、函数、BigInt 和不断变化的时间戳放进键里。

### 结果与结束判断

1. `T[]` 以本次请求条数为准，短页结束。
2. `{ list, total }` 对非负总数裁剪越界记录，累计接收数达到总数结束。负总数按未指定处理。
3. `{ list, noMore }` 显式控制是否结束。与 `total` 同时存在时仍裁剪记录，结束判断优先使用 `noMore`。

空页仍有更多时，组件暂停自动触底和自动补页，用户可以点底部按钮或主动调用 `doLoadMore()` 继续。首次空页可同时显示空态与该按钮。请求进行中重复触底会共用当前追加请求，刷新可以接替未完成的追加。切换条件、清空、卸载会忽略迟到结果，底层网络连接由业务管理。

## 2. 请求方法与编辑

`ref` 使用 `useRef<ZPagingRef<T>>(null)`。请求类方法返回 `Promise<PagingResult<T>>`，成功得到 `{ totalList: T[], noMore: boolean }`。被替换、取消以及无需查询的操作返回当时快照。失败默认拒绝 Promise，事件触发的请求可直接交给内置错误页处理。读取结果时使用 `try/catch`。

| 方法                             | 行为                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `reload(animate?)`               | 从起始页重查一页。`true` 显示下拉刷新动画。                                                                                          |
| `refresh()`                      | 从起始页一次取回已加载范围，保留原列表直到成功。                                                                                     |
| `refreshToPage(n)`               | 一次请求至目标页 n。页码不能小于起始页，成功后按实际返回长度回算页码。                                                               |
| `doLoadMore(from?)`              | 追加下一页。默认 `'click'`，传 `'toBottom'` 时遵守空页保护。未启动、已结束或处于失败时忽略。                                         |
| `retry()`                        | 按失败操作原来的页码、条数和来源重试，已有列表可继续显示。                                                                           |
| `setLocalPaging(data, success?)` | 换成本地全量数组并展示首屏。在 `onQuery` 内可通过 `done.setLocalPaging` 完成本次查询，追加直接切片，远程源下次重载或刷新会重新查询。 |

例如，起始页 1、每页 4 条，加载两页后 `refresh()` 会请求 `{ pageNo: 1, pageSize: 8 }`。`refreshToPage(5)` 请求 20 条，实际只返回 9 条时记录到第 3 页。起始页 0 时 `refreshToPage(2)` 一次请求 12 条。范围刷新需要服务端接受增大的条数。

### 手动完成

`PagingCompletion<T>` 可从 `onQuery` 第三个参数或当前 ref 获取。每次请求只提交一次。对于快速切换条件、定时器和非 Promise 回调，始终用对应请求的 `done`。兼容旧的两参数回调时，异步调用串行执行，请完整返回 Promise，避免回调退出后再通过当前 ref 提交旧数据。

| 方法                                       | 行为                                                                          |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| `complete(list?, success?)`                | 传入数组，省略数组相当于空页。`complete(false)` 或 `success=false` 标记失败。 |
| `completeByTotal(list, total, success?)`   | 按总数判断并裁剪最后一页。                                                    |
| `completeByNoMore(list, noMore, success?)` | 指定是否还有下一页。                                                          |
| `completeByError(error)`                   | 标记失败。传字符串可直接作为内置错误文案，传异常对象可交给自定义错误视图。    |
| `completeByKey(list, key, success?)`       | 只接收匹配 `dataKey` 或 `queryKey` 的数据，不匹配时保留当前请求，等正确结果。 |
| `setLocalPaging(data, success?)`           | 从本次返回的完整数组接管本地分页。                                            |

### 同步编辑与状态

| 方法                                                                        | 行为                                                                                                                             |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `getState()`                                                                | 返回 `PagingState<T>`，含 `totalList`、`pageNo`、`total`、`loading`、`refreshing`、`noMore` 和 `error`。请将返回的数组视为只读。 |
| `getVersion()`                                                              | 返回 `2.0.1`。                                                                                                                   |
| `clear()`                                                                   | 取消未完成操作并清空展示，页码回到起始页。用 `reload` 重启分页。不会删除缓存或本地源数组。                                       |
| `resetTotalData(items)`                                                     | 替换展示数组，保留已查询的页码和后续请求位置。                                                                                   |
| `insertItem(index, item)` / `updateItem(index, item)` / `removeItem(index)` | 以 0 开始的索引增删改。插入允许等于当前长度，越界抛出 `RangeError`。                                                             |
| `addDataFromTop(itemOrItems, toTop?, animated?)`                            | 按给定顺序在头部添加，后两项默认 `true`。不会占用下一页的接收数。                                                                |

编辑只修改当前列表。需要在重查后保留时，请同步业务数据源。需要覆盖缓存时显式调用 `await ref.current?.updateCache()`。

## 3. 加载、空态和布局

| 配置                                                                          | 默认值与规则                                                                                 |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `autoCleanListWhenReload` / `autoScrollToTopWhenReload`                       | 均为 `true`。`reload` 默认立即清空并回顶。需要保留阅读位置时两项都关闭。下拉刷新保留旧内容。 |
| `showRefreshWhenReload`                                                       | `false`，`reload(true)` 可单次开启。                                                         |
| `showLoadingWhenReload` / `showLoadingMoreWhenReload`                         | 默认关闭。分别控制已有内容上方的加载视图和底部分页加载提示。                                 |
| `fullScreenLoading`                                                           | `false`，开启后以遮罩覆盖列表区域，固定区域保留。                                            |
| `loadMoreEnabled`                                                             | `true`，控制内置分页尾部和自动触底。关闭后仍能通过 ref 追加。                                |
| `autoLoadMore`                                                                | `true`，关闭后保留点击入口。`onEndReachedThreshold` 默认 `0.2`，单位是可见长度的比例。       |
| `insideMore`                                                                  | 不设时沿用 FlatList 触底行为。`true` 按内容测量逐页补满首屏，`false` 禁止未满屏时自动追加。  |
| `showLoadMoreButton` / `loadMoreDefaultAsLoading`                             | 默认显示加载按钮。后者开启时，把可自动追加的普通待加载状态显示成加载中，不改变请求状态。     |
| `showNoMore` / `hideNoMoreInside` / `hideNoMoreByLimit`                       | 默认显示到底提示。可隐藏未满一屏或记录数小于指定阈值时的提示。                               |
| `emptyImage` / `errorImage` / `emptyStyle`                                    | 内置空态与失败插图可用 React Native 图片源替换，样式应用于提示容器。                         |
| `hideEmpty` / `showEmptyReload`                                               | 默认显示空态，默认不显示额外的重新加载按钮。                                                 |
| `showBackToTop` / `backToTopThreshold`                                        | 默认关闭，距离顶部超过 400 个布局单位时显示。                                                |
| `backToTopBottom` / `backToTopAnimated` / `backToTopStyle` / `backToTopImage` | 默认距底 16，默认动画滚动，可替换样式和图标。                                                |

渲染函数可返回 `null`。通常使用 `renderItem({ item, index, separators })` 绘制数据，并用 `keyExtractor` 返回稳定唯一的键。

| 渲染入口                                                    | 位置与参数                                                                                     |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `renderTop` / `renderBottom` / `renderLeft` / `renderRight` | 固定在内部列表四周，布局尺寸由 React Native 自动计算。切换查询条件保留主列表外的搜索框等控件。 |
| `ListHeaderComponent` / `ListFooterComponent`               | 随列表滚动，支持组件或元素。尾部位于分页提示之前。                                             |
| `renderHeader({ total })`                                   | 位于滚动头部，可显示总数。                                                                     |
| `renderLoading` / `renderEmpty`                             | 自定义首屏骨架和空状态。                                                                       |
| `renderError({ error, retry })`                             | 首屏失败时显示，保留旧内容时放在列表上方。                                                     |
| `renderLoadMore({ loadMore })` / `renderLoadingMore`        | 分别替换默认加载按钮和追加中的提示。                                                           |
| `renderLoadMoreError({ error, retry })` / `renderNoMore`    | 替换追加失败与结束提示。                                                                       |
| `renderBackToTop({ scrollToTop })`                          | 自定义回顶按钮，调用传入函数仍遵守点击拦截和动画设置。                                         |

## 4. 下拉、二楼与纯刷新

纵向列表默认使用原生下拉刷新。传自定义渲染、阈值、阻尼、完成提示、振动或手势回调时会启用自定义下拉，也可用 `useCustomRefresh` 显式选择。聊天、横向和外层页面滚动不创建内置下拉。Android 自定义模式在头部预留原生滚动距离，ref 的定位和 `onScrollTopChange` 已扣除该距离。`onScroll` 透传原生事件。自定义下拉使用单指手势，拖动中加入第二根手指会取消本次刷新。

| 配置或方法                                                           | 默认值与规则                                                                                                   |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `refreshEnabled` / `reloadWhenRefresh`                               | 默认开启。后者关闭时由 `onRefresh(endRefresh)` 处理刷新。                                                      |
| `refreshThreshold` / `refreshPullRate` / `refreshOutRate`            | 默认阈值 64、拖动系数 0.5、越过阈值后的衰减 0。建议衰减取 0 到 1 之间，越大越难继续拉动。                      |
| `refreshMaxAngle` / `refreshVibrate`                                 | 默认与向下方向夹角至多 45°。可开启达到阈值时振动，Web 跳过。Android 应用需声明 `android.permission.VIBRATE`。  |
| `refreshDuration` / `refreshCompleteDuration`                        | 默认 180 毫秒。可单独指定完成后收起时长，Android 原生滚动仅区分是否动画。                                      |
| `refreshCompleteDelay`                                               | 成功完成时停留毫秒数。默认 0，配置 `renderRefreshComplete` 时默认 400。                                        |
| `refreshingScrollable` / `refreshCompleteScrollable`                 | 刷新期间默认可滚动，自定义完成提示停留期间默认禁止滚动。                                                       |
| `renderRefresh({ distance, progress, status })`                      | `RefreshState` 包含拉动距离、0 到 1 的进度，以及 `pulling`、`ready`、`refreshing`、`complete`、`secondFloor`。 |
| `renderRefreshComplete`                                              | 替换成功停留时的视图，失败不展示成功提示。                                                                     |
| `renderSecondFloor({ close })` / `renderSecondFloorHint`             | 前者提供二楼内容，后者替换深拉提示。达到阈值松手会打开二楼，不会刷新。                                         |
| `secondFloorThreshold` / `secondFloorDuration` / `showSecondFloor`   | 默认 140、220 毫秒、显示内置弹层。仅需业务接管时关闭弹层并监听 `onSecondFloorChange`。                         |
| `endRefresh()` / `closeF2()` / `updateCustomRefresherHeight(height)` | 主动结束当前刷新、关闭二楼、更新自定义刷新区高度与触发阈值。                                                   |
| `showUpdateTime` / `refreshUpdateTimeKey`                            | 可在头部显示上次成功查询或刷新时间。指定独立键能在下次挂载时读回，用同一 `storage` 持久化。                    |

`refresherOnly` 可以在没有分页数据源时包住 `children`。`onRefresh` 返回 Promise 时自动等待结束，返回 void 时由业务调用参数中的 `endRefresh` 或 ref 的 `endRefresh()`。有异步回调时优先用参数中的结束函数，它不能误停新一轮刷新。没有回调时纯刷新会自动结束。普通分页列表设置 `reloadWhenRefresh={false}` 后，也可以在 `onRefresh` 中返回 `ref.current?.reload()` 或 `ref.current?.refresh()`，由对应的查询完成刷新。

```tsx
import { useState } from 'react';
import { Text } from 'react-native';
import { ZPaging } from 'react-native-z-paging';

export function Summary({ refresh }: { refresh: () => Promise<void> }) {
  const [updates, setUpdates] = useState(0);
  return (
    <ZPaging
      refresherOnly
      refreshThreshold={56}
      refreshCompleteDelay={500}
      onRefresh={async () => {
        await refresh();
        setUpdates((n) => n + 1);
      }}
    >
      <Text>已更新 {updates} 次</Text>
    </ZPaging>
  );
}
```

## 5. 缓存、全局配置、主题与接口拦截

`ZPagingProvider` 的 `value` 接受 `PagingConfig`，可嵌套。配置依次由内置默认、外层、内层、当前组件覆盖。`theme` 支持 `light`、`dark`、`system`，默认浅色。主题影响内置状态、回顶按钮、列表背景和联动标签，业务行和自定义插槽自行设置颜色。

`locale` 默认 `zh-Hans`，另有 `zh-Hant`、`en` 和 `system`。系统模式用 Intl 识别简繁中文，其余语言回退至英文。`PagingText` 中的文案都能单独覆盖。

- 首屏和空态可设置 `loadingText`、`emptyText`、`errorText`、`reloadText`。
- 分页可设置 `loadMoreText`、`loadingMoreText`、`loadMoreErrorText`、`noMoreText`。
- 刷新可设置 `pullText`、`releaseText`、`refreshingText`、`refreshCompleteText`、`secondFloorText`、`updateTimeText`。
- 回顶按钮可设置 `backToTopText`。

### 选择缓存策略

指定 `cacheKey` 才缓存查询列表。缓存按名称、查询条件、数据标识、数据源类型、分页参数、模式等隔离。账号、筛选条件和排序需要由业务写进 `queryKey`。每个存储空间保留最近写入的 20 份列表快照，刷新时间单独存放。`localData` 和临时本地切片不写列表缓存。

| `cacheMode` | 读写行为                                                                                                  |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| `default`   | 默认。挂载时先回显首屏，`auto` 开启时继续查询。本次挂载首次成功的非追加查询写入首屏，后续刷新不自动覆盖。 |
| `always`    | 先回显再查询，每次成功的首查、重载、下拉和范围刷新都更新首屏。                                            |
| `restore`   | 成功的查询和追加保存完整列表、页码及进度。命中后直接恢复，需重新查询时主动 `reload()`。                   |

`updateCache()` 按当前策略手动保存并可等待写入。`clearPagingCache('orders', storage)` 清除同名的所有条件，`clearPagingCache(undefined, storage)` 清除该适配器的所有列表。省略 `storage` 仅操作内存。清除列表不清除单独记录的刷新时间。

`PagingStorage` 需要实现 `getItem`、`setItem` 和 `removeItem`，允许同步或异步实现。默认只用进程内存。示例安装了可选的 AsyncStorage，其他项目使用前要自行安装并完成原生配置。持久化内容必须能安全地进行 JSON 序列化，组件不会加密，不要存令牌或敏感数据。写入失败可由 `onCacheError` 处理，远程请求仍然可用。

```tsx
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from 'react-native';
import { ZPaging, ZPagingProvider, clearPagingCache } from 'react-native-z-paging';

export function ReadingList({ account }: { account: string }) {
  return (
    <ZPagingProvider value={{ storage: AsyncStorage, theme: 'system', locale: 'system' }}>
      <ZPaging
        cacheKey="reading"
        cacheMode="always"
        queryKey={[account]}
        query={() => ['山海', '松风']}
        renderItem={({ item }) => <Text>{item}</Text>}
      />
    </ZPagingProvider>
  );
}

export const clearReadingList = () => clearPagingCache('reading', AsyncStorage);
```

### 统一接口格式

`fetchParams` 先合并到请求中，组件的分页参数优先。`PagingInterceptor.request` 同步改写参数，`response` 可异步把 `query` 或 `fetch` 的原始结果转为标准分页格式。抛出错误即进入重试流程。`onQuery` 手动提交结果，跳过自动响应映射。

```tsx
import { Text } from 'react-native';
import { ZPaging } from 'react-native-z-paging';

type Row = { id: number; name: string };
type Payload = { records: Row[]; count: number };

export function Catalog({ get }: { get: (params: Record<string, unknown>) => Promise<Payload> }) {
  return (
    <ZPaging<Row>
      fetch={get}
      fetchParams={{ sort: 'price' }}
      interceptor={{
        request: (params) => ({ ...params, client: 'mobile' }),
        response: (raw) => {
          const { records, count } = raw as Payload;
          return { list: records, total: count };
        },
      }}
      renderItem={({ item }) => <Text>{item.name}</Text>}
    />
  );
}
```

## 6. 聊天记录

`chatMode` 使用反向列表，数据按照新到旧排列，最新项排在数组开头并显示在屏幕底部。向上翻历史会查下一页，普通下拉关闭。默认使用 `maintainVisibleContentPosition` 维护阅读位置。请提供稳定、唯一的消息 ID，并为服务端的历史查询固定边界，避免新消息影响历史页码。

| 入口                                                                  | 行为                                                                                                        |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `addChatRecordData(itemOrItems, toBottom?, animated?)`                | 按给定顺序前插单条或一组消息。默认动画回到底部，传 `false` 可继续阅读历史。即时消息不占用历史查询的接收数。 |
| `doChatRecordLoadMore()`                                              | 聊天模式下主动请求更早记录。                                                                                |
| `renderChatLoading({ status, loadMore, retry })` / `renderChatNoMore` | 定制顶部加载、默认、重试和最早消息状态。                                                                    |
| `showChatLoadingWhenReload` / `chatLoadingMoreDefaultAsLoading`       | 默认关闭。可在重查时显示聊天加载提示，或把默认历史入口显示为加载中。                                        |
| `autoHideKeyboardWhenChat`                                            | 默认开启。触摸消息区收起键盘。                                                                              |
| `autoAdjustPositionWhenChat` / `chatAdjustPositionOffset`             | 默认开启遮挡补偿，额外偏移默认 0。内置逻辑按实际遮挡高度补齐。已有页面级键盘避让时可关闭。                  |
| `autoToBottomWhenChat`                                                | 默认关闭。开启后键盘弹起时回到最新消息。                                                                    |
| `addKeyboardHeightChangeListener()`                                   | 手动重新订阅键盘事件。聊天模式挂载时自动订阅，卸载时移除。                                                  |

```tsx
import { useRef, useState } from 'react';
import { Button, Text, TextInput, View } from 'react-native';
import { ZPaging, type ZPagingRef } from 'react-native-z-paging';

type Message = { id: string; text: string };
export function Conversation({ history }: { history: Message[] }) {
  const list = useRef<ZPagingRef<Message>>(null);
  const [text, setText] = useState('');
  const send = () => {
    if (!text.trim()) return;
    list.current?.addChatRecordData({ id: String(Date.now()), text });
    setText('');
  };
  return (
    <ZPaging
      ref={list}
      chatMode
      autoToBottomWhenChat
      localData={history}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <Text>{item.text}</Text>}
      renderBottom={() => (
        <View>
          <TextInput value={text} onChangeText={setText} />
          <Button title="发送" onPress={send} />
        </View>
      )}
    />
  );
}
```

示例只演示界面插入，真实消息发送、去重和历史持久化由业务负责。

## 7. 列表、瀑布流与吸顶

普通列表沿用 [FlatList](https://reactnative.dev/docs/flatlist) 的虚拟化、`getItemLayout`、`windowSize`、`extraData`、`ItemSeparatorComponent` 和 `stickyHeaderIndices` 等。等高宫格直接用 `numColumns`。静态头部可组合 `ListHeaderComponent` 和 `stickyHeaderIndices={[0]}`。

`masonry` 按当前最短列排布，默认两列。可提供 `getItemHeight(item, index, columnWidth)`，返回包含标题、图片和留白的正数高度。不提供时以 `estimatedItemHeight`（默认 180）占位，布局后批量测高并更新列。实际宽度改变时重新计算。给卡片内部留间距，保证稳定的键。高度未知时跨屏定位会先按估算值计算，要求精确远跳时请提供真实高度。

```tsx
import { View, Text } from 'react-native';
import { ZPaging, ZPagingTabs } from 'react-native-z-paging';

type Photo = { id: string; title: string; ratio: number };
export function Gallery({ photos }: { photos: Photo[] }) {
  return (
    <ZPagingTabs
      renderHeader={() => <Text>相册</Text>}
      tabs={['全部', '横图'].map((title, i) => ({
        key: String(i),
        title,
        render: () => (
          <ZPaging<Photo>
            query={() => ({ list: i ? photos.filter((p) => p.ratio > 1) : photos, noMore: true })}
            masonry
            numColumns={2}
            keyExtractor={(item) => item.id}
            getItemHeight={(item, _index, width) => width / item.ratio + 32}
            renderItem={({ item }) => (
              <View>
                <View style={{ aspectRatio: item.ratio, backgroundColor: '#dbe9e1' }} />
                <Text numberOfLines={1}>{item.title}</Text>
              </View>
            )}
          />
        ),
      }))}
    />
  );
}
```

`ZPagingTabsProps` 中的 `tabs` 是 `ZPagingTab[]`，每项使用稳定的 `key`、`title` 和 `render`。`renderHeader` 为共享头部。首次选中时挂载各页，切换保留分页。可点标签或横滑，头部未完全收起时对齐各页，已吸顶时保留各自的深层位置。共享头部重新测量后，已吸顶的标签栏继续停在顶部。每页应返回一个独立的纵向列表。

瀑布流内部使用一个 FlatList 行承载网格，窗口按列二分查找，保留上下缓冲。该模式的逐卡片可见回调请用 `onVirtualListChange`，原生逐行分隔、`getItemLayout` 和 FlatList 的逐行可见回调不适用于网格中的单张卡片。

| 虚拟列表方法                           | 行为                                                   |
| -------------------------------------- | ------------------------------------------------------ |
| `doInsertVirtualListItem(item, index)` | 插入数据。与 `insertItem(index, item)` 参数顺序不同。  |
| `didUpdateVirtualListCell(index)`      | 使该项高度测量失效并请求重新渲染。                     |
| `didDeleteVirtualListCell(index)`      | 从列表移除这一项。若使用了 `removeItem` 不要重复调用。 |
| `updateVirtualListRender()`            | 刷新渲染并清除整个瀑布流高度缓存。                     |

## 8. 页面滚动和定位

`layoutOnly` 只渲染固定区域和 `children`，不创建列表、分页 ref 或刷新控制器。可用它包住业务自己的滚动容器。

`usePageScroll` 适合短列表跟随外层纵向 ScrollView 滚动。请让列表直接放在外层内容中，转发 `onPageScroll`，再提供 `pageScrollRef` 供主动定位。该模式使用普通行，所有已加载项目都会挂载，不提供 FlatList 虚拟化、聊天、瀑布流或内置下拉。需要下拉时给外层加 `RefreshControl` 并调用列表的 `reload()`。固定在整页之外的控件应放在外层 ScrollView 的同级。

外层滚动进入触底阈值后，同一内容长度的连续事件只触发一次。离开再进入阈值，或追加内容使末端变化后，可再次触发。请求进行中、失败待重试或已经到达末页时不会重复追加。

```tsx
import { useRef, type ComponentRef } from 'react';
import { ScrollView, Text } from 'react-native';
import { ZPaging, type ZPagingRef } from 'react-native-z-paging';

const rows = ['一', '二', '三', '四', '五'];
export function Page() {
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const list = useRef<ZPagingRef<string>>(null);
  return (
    <ScrollView ref={page} scrollEventThrottle={16} onScroll={(e) => list.current?.onPageScroll(e)}>
      <Text>本周推荐</Text>
      <ZPaging
        usePageScroll
        ref={list}
        pageScrollRef={page}
        localData={rows}
        pageSize={2}
        renderItem={({ item }) => <Text>{item}</Text>}
      />
    </ScrollView>
  );
}
```

| 方法                                                                                              | 说明                                                                                                               |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `scrollToTop(animated?)` / `scrollToBottom(animated?)`                                            | 按屏幕的顶部和底部滚动，默认动画。聊天模式自动反转。                                                               |
| `scrollToOffset({ offset, animated })`                                                            | 沿当前滚动轴定位。                                                                                                 |
| `scrollToIndex({ index, viewPosition, viewOffset, animated })`                                    | 按 0 起始的数据索引定位，多列自动换算行。目标须已加载，常规远跳请设置 `getItemLayout` 或 `onScrollToIndexFailed`。 |
| `scrollToY(y, offset?, animated?)` / `scrollToX(x, offset?, animated?)`                           | 按纵向或横向绝对位置定位。轴必须与列表匹配，横向仅适用于内部列表。                                                 |
| `scrollIntoViewByIndex(index, offset?, animated?)` / `scrollIntoViewById(id, offset?, animated?)` | 按索引或字符串键定位。键优先取 `keyExtractor`，其次为行的 `key`、`id` 或索引。按键方法返回是否找到。               |
| `scrollIntoViewByNodeTop(top, offset?, animated?)`                                                | 传目标相对可视容器顶部的当前距离，加上当前滚动量得到绝对位置。                                                     |
| `updatePageScrollTop(offset)` / `pageReachBottom()`                                               | 只有位置和触底回调时手动通知列表。已有完整 `onPageScroll` 时无需重复转发。                                         |

按轴和 `scrollIntoView…` 兼容方法默认偏移 0、不使用动画，正偏移在目标前预留距离。数值按 React Native 布局单位计算。

## 9. 事件

| 回调                                                                                      | 触发条件                                                                                                                                                              |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onListChange(list)`                                                                      | 查询、清空、编辑、恢复缓存等使展示数组变化。                                                                                                                          |
| `onLoadFailedChange(failed, error?)`                                                      | 从正常变为失败，或重试清除失败。                                                                                                                                      |
| `onLoadMoreStatusChange(status)`                                                          | `LoadingStatus` 在 `default`、`loading`、`fail`、`no-more` 之间变化。                                                                                                 |
| `onRefresh(endRefresh)` / `onRefreshEnd(success)`                                         | 下拉开始与刷新请求结束。主动重载或范围刷新结束也会触发后者。                                                                                                          |
| `onRefreshStatusChange(status)` / `onRestore()`                                           | 刷新头状态变化及回到初始状态。                                                                                                                                        |
| `onRefreshTouchStart(y)` / `onRefreshTouchMove(distance)` / `onRefreshTouchEnd(distance)` | 自定义手势开始、经过阻尼后的距离变化及松手。                                                                                                                          |
| `onSecondFloorChange(open)`                                                               | 进入或关闭二楼。                                                                                                                                                      |
| `onEmptyPress()` / `onEmptyReload()` / `onBackToTopPress()`                               | 默认空态点击、重新加载、点击回顶。后两者返回 `false` 可阻止默认操作。                                                                                                 |
| `onReachTop()` / `onReachBottom()`                                                        | 回到起点和到达加载边界。聊天时历史方向在屏幕上方。                                                                                                                    |
| `onScrollDirectionChange(direction)` / `onTouchDirectionChange(direction)`                | 滚动偏移方向、手指上下移动方向发生改变，值为 `up` 或 `down`。                                                                                                         |
| `onScrollTopChange(offset)` / `onContentHeightChanged(height)`                            | 主轴偏移或内容高度变化。仍可直接传 `onScroll` 和 `onContentSizeChange`。                                                                                              |
| `onKeyboardHeightChange(height)` / `onHideKeyboard()`                                     | 聊天键盘高度变化、触摸列表主动收键盘。                                                                                                                                |
| `onVirtualListChange(items)` / `onVirtualPlaceholderTopHeight(height)`                    | 普通列表报告可见项，提供 `getItemLayout` 时也报告顶部高度。瀑布流报告含缓冲区的渲染窗口和顶部占位。普通列表使用 `viewabilityConfigCallbackPairs` 时由原生回调组接管。 |
| `onItemPress(item, index)`                                                                | 点击内置行。需要更细粒度的触控时在 `renderItem` 内自行处理。                                                                                                          |
| `onCacheError(error)`                                                                     | 存储适配器读写失败。                                                                                                                                                  |

公开类型还包括 `ZPagingProps<T>`、`Query<T>`、`OnQuery<T>`、`PagingEvents<T>`、`PagingLocale` 与 `PagingInterceptor`。其余渲染、滚动属性参见 [FlatList](https://reactnative.dev/docs/flatlist)。
