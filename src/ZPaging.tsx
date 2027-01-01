import {
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  FlatList,
  type FlatListProps,
  Image,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MasonryGrid, type MasonryHandle } from './components/MasonryGrid.js';
import { PageRows, type PageRowsHandle } from './components/PageRows.js';
import { usePullRefresh } from './components/PullRefresh.js';
import { DarkMode, Status } from './components/Status.js';
import { renderRow, renderStatus, slot } from './components/slots.js';
import { usePagingConfig } from './config.js';
import { listProps } from './listProps.js';
import type { PagingText, ZPagingProps, ZPagingRef } from './types.js';
import { useChatKeyboard } from './useChatKeyboard.js';
import { useTabScroll } from './ZPagingTabs.js';
import { usePaging } from './usePaging.js';

// 单独推断游标入参，避免内联 query 的 lastItem 与返回的行类型循环推断。
export function ZPaging<T extends Last, Last = T>(props: ZPagingProps<T, Last>) {
  const p = usePagingConfig(props);
  const manualQueueRef = useRef(Promise.resolve());
  const { pageSize = 20, defaultPageNo = 1, numColumns = 1 } = p;
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new RangeError('Invalid pageSize');
  if (!Number.isInteger(defaultPageNo) || defaultPageNo < 0)
    throw new RangeError('Invalid defaultPageNo');
  if (!Number.isInteger(numColumns) || numColumns < 1) throw new RangeError('Invalid numColumns');
  const source = p.localData ? 'local' : p.onQuery ? 'manual' : p.fetch ? 'fetch' : 'query';
  const identity = JSON.stringify([
    p.cacheKey,
    p.queryKey,
    p.dataKey,
    pageSize,
    defaultPageNo,
    source,
    !!p.layoutOnly,
    !!p.refresherOnly,
    p.cacheMode ?? 'default',
  ]);
  const content = p.layoutOnly ? (
    <View style={[styles.fill, p.style]} testID={p.testID}>
      {p.children}
    </View>
  ) : (
    <PagingList<T>
      key={identity}
      options={{ ...p, pageSize, defaultPageNo }}
      nativeProps={listProps(props)}
      identity={identity}
      manualQueueRef={manualQueueRef}
    />
  );
  return (
    <DarkMode value={p.dark}>
      {p.renderTop?.()}
      {p.renderLeft || p.renderRight ? (
        <View style={styles.sides}>
          {p.renderLeft?.()}
          <View style={styles.fill}>{content}</View>
          {p.renderRight?.()}
        </View>
      ) : (
        content
      )}
      {!p.chatMode && p.renderBottom?.()}
    </DarkMode>
  );
}

type ListProps<T> = {
  options: ZPagingProps<T> &
    PagingText & { dark: boolean; defaultPageNo: number; pageSize: number };
  nativeProps: Partial<FlatListProps<T>>;
  identity: string;
  manualQueueRef: RefObject<Promise<void>>;
};
type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

function PagingList<T>({ options: p, nativeProps, identity, manualQueueRef }: ListProps<T>) {
  const list = useRef<FlatList<T>>(null);
  const grid = useRef<MasonryHandle>(null);
  const external = useRef<PageRowsHandle>(null);
  const headerHeight = useRef(0);
  const offsetY = useRef(0);
  const touch = useRef<{ y: number; direction?: 'up' | 'down' } | null>(null);
  const direction = useRef<'up' | 'down' | undefined>(undefined);
  const reachedLength = useRef<number | null>(null);
  const [away, setAway] = useState(false);
  const [revision, redraw] = useState(0);
  const [viewport, setViewport] = useState(0);
  const [contentSize, setContentSize] = useState(0);
  const [measuredItems, setMeasuredItems] = useState<T[]>();
  const {
    page,
    actions,
    pull: refresh,
    prepend,
  } = usePaging<T>({ ...p, identity, manualQueueRef, onReloadTop: () => scrollToTop(false) });
  const inverted = p.chatMode || p.inverted;
  const refreshable =
    p.refreshEnabled !== false && !p.chatMode && !p.horizontal && !p.usePageScroll;
  const custom =
    refreshable &&
    (p.useCustomRefresh ??
      !!(
        p.renderRefresh ||
        p.renderRefreshComplete ||
        p.renderSecondFloor ||
        p.onSecondFloorChange ||
        p.refreshThreshold ||
        p.refreshVibrate ||
        p.refreshCompleteDelay ||
        p.refreshPullRate ||
        p.refreshOutRate ||
        p.refreshMaxAngle ||
        p.refreshDuration != null ||
        p.onRefreshTouchMove ||
        p.onRefreshTouchStart ||
        p.onRefreshTouchEnd
      ));
  const refreshing = page.loading === 'refresh';
  const pull = usePullRefresh<T>({
    list,
    offset: offsetY,
    enabled: custom,
    refreshing: refreshing && !!page.animate,
    completed: page.completedRefresh,
    pull: refresh,
    options: p,
    onSize: handleSize,
  });
  const inset = pull.inset;
  const tab = useTabScroll(list, offsetY, inset);
  const canLoad = p.loadMoreEnabled !== false && !p.refresherOnly && tab?.active !== false;
  const automatic = canLoad && p.autoLoadMore !== false;
  const inside = viewport > 0 && contentSize > 0 && contentSize <= viewport + 1;
  const renderItem = renderRow(p);
  const keyOf = (item: T, index: number) =>
    p.keyExtractor?.(item, index) ??
    String(
      (item as { key?: string | number } | null)?.key ??
        (item as { id?: string | number } | null)?.id ??
        index,
    );

  function handleSize(w: number, h: number) {
    if (!p.usePageScroll && (p.insideMore !== undefined || p.hideNoMoreInside))
      setContentSize(p.horizontal ? w : h - inset);
    if (p.insideMore) setMeasuredItems(page.items);
    p.onContentHeightChanged?.(h - inset);
    p.onContentSizeChange?.(w, h);
  }
  function bottom() {
    p.onReachBottom?.();
    if (
      automatic &&
      (p.insideMore !== false || p.usePageScroll || (viewport > 0 && contentSize > viewport + 1))
    )
      void actions.doLoadMore('toBottom');
  }
  useLayoutEffect(() => {
    if (
      p.insideMore &&
      automatic &&
      inside &&
      measuredItems === page.items &&
      page.items.length &&
      !page.loading &&
      !page.failure &&
      !page.noMore &&
      !page.emptyPage
    ) {
      void actions.doLoadMore('toBottom');
    }
  }, [automatic, inside, page, p.insideMore, actions, measuredItems]);

  function scrollToOffset(params: Parameters<ZPagingRef<T>['scrollToOffset']>[0]) {
    if (p.usePageScroll)
      p.pageScrollRef?.current?.scrollTo({ y: params.offset, animated: params.animated });
    else list.current?.scrollToOffset({ ...params, offset: params.offset + inset });
  }
  function scrollToStart(animated = true) {
    scrollToOffset({ offset: 0, animated });
  }
  function scrollToEnd(animated = true) {
    if (p.usePageScroll) p.pageScrollRef?.current?.scrollToEnd({ animated });
    else list.current?.scrollToEnd({ animated });
  }
  const scrollToTop = inverted ? scrollToEnd : scrollToStart;
  const scrollToBottom = inverted ? scrollToStart : scrollToEnd;
  const keyboard = useChatKeyboard(p, () => scrollToBottom(false));
  function scrollToIndex(params: Parameters<ZPagingRef<T>['scrollToIndex']>[0]) {
    const { index, animated, viewPosition = 0, viewOffset = 0 } = params;
    if (index < 0 || index >= page.items.length) return;
    if (external.current) {
      scrollToOffset({ offset: Math.max(0, external.current.top(index) - viewOffset), animated });
    } else if (grid.current) {
      const y = headerHeight.current + grid.current.offset(index, viewPosition) - viewOffset;
      list.current?.scrollToOffset({ offset: Math.max(inset, y), animated });
    } else
      list.current?.scrollToIndex({ ...params, index: Math.floor(index / (p.numColumns ?? 1)) });
  }
  function reportOffset(y: number) {
    const last = offsetY.current;
    offsetY.current = y;
    if (last === y) return;
    const next = y > last ? 'down' : 'up';
    if (direction.current !== next) {
      direction.current = next;
      p.onScrollDirectionChange?.(next);
    }
    if (last > 0 && y <= 0) p.onReachTop?.();
    p.onScrollTopChange?.(Math.max(0, y));
    if (tab?.active) tab.scroll(y);
  }
  function handleScroll(event: ScrollEvent) {
    const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
    const y = p.horizontal ? contentOffset.x : contentOffset.y - inset;
    const length = p.horizontal ? contentSize.width : contentSize.height - inset;
    const size = p.horizontal ? layoutMeasurement.width : layoutMeasurement.height;
    reportOffset(y);
    if (custom) pull.onScroll(y);
    grid.current?.scroll(contentOffset.y - headerHeight.current, layoutMeasurement.height);
    if (p.showBackToTop)
      setAway((inverted ? length - size - y : y) > (p.backToTopThreshold ?? 400));
    if (p.usePageScroll) {
      const hit = length - y - size <= size * (p.onEndReachedThreshold ?? 0.2);
      // 短页追加后可能始终处于阈值内，按内容长度识别新的末端。
      if (!hit) reachedLength.current = null;
      else if (reachedLength.current !== length) {
        reachedLength.current = length;
        bottom();
      }
    }
    p.onScroll?.(event);
  }

  useImperativeHandle(p.ref, () => ({
    ...actions,
    getVersion: () => '2.0.1',
    scrollToTop,
    scrollToBottom,
    scrollToOffset,
    scrollToIndex,
    scrollToY(y, offset = 0, animated = false) {
      if (!p.horizontal) scrollToOffset({ offset: Math.max(0, y - offset), animated });
    },
    scrollToX(x, offset = 0, animated = false) {
      if (p.horizontal && !p.usePageScroll)
        scrollToOffset({ offset: Math.max(0, x - offset), animated });
    },
    scrollIntoViewByIndex(index, offset = 0, animated = false) {
      scrollToIndex({ index, viewOffset: offset, animated });
    },
    scrollIntoViewById(id, offset = 0, animated = false) {
      const index = page.items.findIndex((item, i) => keyOf(item, i) === id);
      if (index < 0) return false;
      scrollToIndex({ index, viewOffset: offset, animated });
      return true;
    },
    scrollIntoViewByNodeTop(top, offset = 0, animated = false) {
      scrollToOffset({ offset: Math.max(0, offsetY.current + top - offset), animated });
    },
    doInsertVirtualListItem: (item, index) => actions.insertItem(index, item),
    didUpdateVirtualListCell: (index) => {
      grid.current?.invalidate(index);
      redraw((n) => n + 1);
    },
    didDeleteVirtualListCell: actions.removeItem,
    updateVirtualListRender: () => {
      grid.current?.invalidate();
      redraw((n) => n + 1);
    },
    updateCustomRefresherHeight: pull.setHeight,
    closeF2: pull.close,
    addDataFromTop(data, toTop = true, animated = true) {
      prepend(data);
      if (toTop) scrollToTop(animated);
    },
    addChatRecordData(data, toBottom = true, animated = true) {
      if (!p.chatMode) return;
      prepend(data);
      if (toBottom) scrollToBottom(animated);
    },
    doChatRecordLoadMore: () =>
      p.chatMode
        ? actions.doLoadMore()
        : Promise.resolve({ totalList: page.items, noMore: page.noMore }),
    addKeyboardHeightChangeListener: keyboard.listen,
    updatePageScrollTop: reportOffset,
    pageReachBottom: bottom,
    onPageScroll: handleScroll,
  }));

  const latestVisible = useRef({ options: p, items: page.items });
  const previousTop = useRef<number>(-1);
  useLayoutEffect(() => {
    latestVisible.current = { options: p, items: page.items };
  });
  const visible = useCallback<NonNullable<FlatListProps<T>['onViewableItemsChanged']>>((info) => {
    const { options, items } = latestVisible.current;
    options.onViewableItemsChanged?.(info);
    if (options.masonry) return;
    options.onVirtualListChange?.(info.viewableItems.map((token) => token.item));
    if (options.onVirtualPlaceholderTopHeight && options.getItemLayout) {
      const row = Math.floor((info.viewableItems[0]?.index ?? 0) / (options.numColumns ?? 1));
      const top = row > 0 ? options.getItemLayout(items, row).offset : 0;
      if (top !== previousTop.current) {
        previousTop.current = top;
        options.onVirtualPlaceholderTopHeight(top);
      }
    }
  }, []);

  const status = renderStatus(
    p,
    page,
    inside,
    () => void actions.doLoadMore(),
    () => void actions.retry(),
    () => void actions.reload(),
  );
  const time = p.showUpdateTime && page.updatedAt != null && (
    <Status text={p.updateTimeText + ' ' + new Date(page.updatedAt).toLocaleString(p.locale)} />
  );
  const header = p.renderHeader?.({ total: page.total });
  const heading =
    pull.header ||
    tab ||
    p.ListHeaderComponent ||
    header ||
    time ||
    status.heading ||
    p.refresherOnly ? (
      <>
        {pull.header}
        {tab && <View style={{ height: tab.inset }} />}
        {slot(p.ListHeaderComponent)}
        {header}
        {time}
        {status.heading}
        {p.refresherOnly && p.children}
      </>
    ) : undefined;
  const footer =
    p.ListFooterComponent || status.footer ? (
      <>
        {slot(p.ListFooterComponent)}
        {status.footer}
      </>
    ) : undefined;

  // 瀑布流只占一个 FlatList 行，行内按列高独立计算可视窗口。
  const gridRow: Partial<FlatListProps<T>> | undefined = p.masonry
    ? {
        data: page.items.slice(0, 1),
        numColumns: 1,
        keyExtractor: () => 'masonry',
        columnWrapperStyle: undefined,
        getItemLayout: undefined,
        renderItem: ({ separators }) => (
          <MasonryGrid
            ref={grid}
            items={page.items}
            columns={p.numColumns ?? 2}
            getItemHeight={p.getItemHeight}
            estimatedItemHeight={p.estimatedItemHeight}
            keyExtractor={p.keyExtractor}
            renderItem={renderItem}
            separators={separators}
            onVirtualListChange={p.onVirtualListChange}
            onVirtualPlaceholderTopHeight={p.onVirtualPlaceholderTopHeight}
          />
        ),
      }
    : undefined;
  const view = p.usePageScroll ? (
    <PageRows
      {...nativeProps}
      ref={external}
      items={page.items}
      renderItem={renderItem}
      header={heading}
      empty={status.empty}
      footer={footer}
      onContentSizeChange={handleSize}
    />
  ) : (
    <FlatList<T>
      key={p.masonry ? 'masonry' : p.numColumns}
      ref={list}
      scrollEventThrottle={16}
      onEndReachedThreshold={0.2}
      {...nativeProps}
      data={page.items}
      renderItem={renderItem}
      extraData={revision ? [p.extraData, revision] : p.extraData}
      {...gridRow}
      inverted={inverted}
      maintainVisibleContentPosition={
        p.maintainVisibleContentPosition ??
        (p.chatMode ? { minIndexForVisible: 0, autoscrollToTopThreshold: 20 } : undefined)
      }
      contentContainerStyle={
        tab || inset
          ? [{ minHeight: tab ? tab.minHeight + inset : pull.minHeight }, p.contentContainerStyle]
          : p.contentContainerStyle
      }
      progressViewOffset={p.progressViewOffset ?? tab?.inset}
      onScroll={handleScroll}
      onViewableItemsChanged={p.viewabilityConfigCallbackPairs ? undefined : visible}
      onLayout={(event) => {
        if (p.insideMore !== undefined || p.hideNoMoreInside) {
          const { width, height } = event.nativeEvent.layout;
          setViewport(p.horizontal ? width : height);
        }
        p.onLayout?.(event);
      }}
      onTouchStart={(event) => {
        touch.current = { y: event.nativeEvent.pageY };
        keyboard.dismiss();
        p.onTouchStart?.(event);
      }}
      onTouchMove={(event) => {
        const y = event.nativeEvent.pageY;
        if (touch.current && touch.current.y !== y) {
          const d = y < touch.current.y ? 'up' : 'down';
          if (d !== touch.current.direction) p.onTouchDirectionChange?.(d);
          touch.current = { direction: d, y };
        }
        p.onTouchMove?.(event);
      }}
      onContentSizeChange={handleSize}
      {...(custom ? pull.listProps : undefined)}
      scrollEnabled={
        (refreshing && p.refreshingScrollable === false) ||
        (custom && pull.complete && !p.refreshCompleteScrollable)
          ? false
          : p.scrollEnabled
      }
      refreshing={refreshing && !!page.animate}
      onRefresh={refreshable && !custom ? () => void refresh() : undefined}
      onEndReached={canLoad || p.onReachBottom ? bottom : undefined}
      ListHeaderComponent={
        p.masonry && heading ? (
          <View
            onLayout={(e) => {
              headerHeight.current = e.nativeEvent.layout.height;
            }}
          >
            {heading}
          </View>
        ) : (
          heading
        )
      }
      ListEmptyComponent={status.empty ?? undefined}
      ListFooterComponent={footer}
    />
  );
  const content = custom ? (
    <View style={styles.fill} {...pull.handlers}>
      {pull.overlay}
      {view}
      {pull.modal}
    </View>
  ) : (
    view
  );
  const back = () => {
    if (p.onBackToTopPress?.() !== false) scrollToTop(p.backToTopAnimated !== false);
  };
  const withControls =
    p.showBackToTop || p.fullScreenLoading || p.dark ? (
      <View style={[styles.fill, p.dark && styles.dark]}>
        {content}
        {status.overlay && (
          <View style={[styles.overlay, p.dark && styles.dark]}>{status.overlay}</View>
        )}
        {away && p.showBackToTop && (
          <View style={[styles.float, { bottom: p.backToTopBottom ?? 16 }]}>
            {p.renderBackToTop ? (
              <BackSlot render={p.renderBackToTop} onPress={back} />
            ) : (
              <Pressable
                accessibilityLabel={p.backToTopText}
                accessibilityRole="button"
                style={[styles.back, p.dark && styles.light, p.backToTopStyle]}
                onPress={back}
              >
                {p.backToTopImage ? (
                  <Image style={styles.icon} source={p.backToTopImage} />
                ) : (
                  <Text style={{ color: p.dark ? '#18372f' : 'white' }}>{p.backToTopText}</Text>
                )}
              </Pressable>
            )}
          </View>
        )}
      </View>
    ) : (
      content
    );
  return p.chatMode ? (
    <View style={styles.fill} ref={keyboard.host} collapsable={false}>
      {withControls}
      {p.renderBottom?.()}
      <View style={{ height: keyboard.padding }} />
    </View>
  ) : (
    withControls
  );
}

function BackSlot({
  render,
  onPress,
}: {
  render: NonNullable<ZPagingProps<unknown>['renderBackToTop']>;
  onPress: () => void;
}) {
  return render({ scrollToTop: onPress });
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sides: { flex: 1, flexDirection: 'row' },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#ffffffee',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dark: { backgroundColor: '#121817' },
  light: { backgroundColor: '#f2f6f4' },
  float: { position: 'absolute', right: 16 },
  back: { padding: 12, borderRadius: 22, backgroundColor: '#253634' },
  icon: { width: 24, height: 24 },
});
