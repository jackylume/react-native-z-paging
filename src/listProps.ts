import type { FlatListProps } from 'react-native';
import type { ZPagingProps } from './types.js';

// FlatList 会把未知属性继续传给原生 ScrollView 或 Web DOM，不能直接展开业务属性。
const internal = new Set(
  `
query fetch onQuery localData ref queryKey dataKey fetchParams cacheKey refreshUpdateTimeKey chatMode masonry getItemHeight estimatedItemHeight layoutOnly refresherOnly usePageScroll pageScrollRef children
auto defaultPageNo pageSize refreshEnabled loadMoreEnabled showUpdateTime showBackToTop backToTopThreshold backToTopBottom backToTopAnimated backToTopImage backToTopStyle autoLoadMore insideMore hideNoMoreInside hideNoMoreByLimit showNoMore showLoadMoreButton loadMoreDefaultAsLoading localPagingLoadingTime
autoScrollToTopWhenReload autoCleanListWhenReload showRefreshWhenReload showLoadingMoreWhenReload delay minDelay concat callNetworkReject cacheMode storage interceptor locale theme emptyImage errorImage emptyStyle showEmptyReload hideEmpty fullScreenLoading showLoadingWhenReload
useCustomRefresh refreshThreshold refreshPullRate refreshOutRate refreshMaxAngle refreshCompleteDelay refreshDuration refreshVibrate refreshingScrollable refreshCompleteScrollable refreshCompleteDuration reloadWhenRefresh secondFloorThreshold secondFloorDuration showSecondFloor
autoHideKeyboardWhenChat autoAdjustPositionWhenChat autoToBottomWhenChat chatAdjustPositionOffset showChatLoadingWhenReload chatLoadingMoreDefaultAsLoading
onListChange onRefresh onRefreshEnd onRestore onRefreshStatusChange onRefreshTouchStart onRefreshTouchMove onRefreshTouchEnd onSecondFloorChange onLoadMoreStatusChange onLoadFailedChange onBackToTopPress onEmptyPress onEmptyReload onReachTop onReachBottom onScrollDirectionChange onTouchDirectionChange onScrollTopChange onContentHeightChanged onKeyboardHeightChange onHideKeyboard onCacheError onVirtualListChange onVirtualPlaceholderTopHeight onItemPress
`
    .trim()
    .split(/\s+/),
);

export function listProps<T>(props: ZPagingProps<T>) {
  const entries = Object.entries(props).filter(
    ([key]) =>
      !internal.has(key) &&
      !key.endsWith('Text') &&
      (!key.startsWith('render') || key === 'renderItem' || key === 'renderScrollComponent'),
  );
  return Object.fromEntries(entries) as Partial<FlatListProps<T>>;
}
