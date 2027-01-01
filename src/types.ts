import type { ReactElement, ReactNode, Ref } from 'react';
import type {
  FlatList,
  FlatListProps,
  ImageSourcePropType,
  StyleProp,
  ViewStyle,
} from 'react-native';

export type QueryFrom = 'initial' | 'reload' | 'refresh' | 'user-pull-down' | 'load-more';
export type PageParams<T = unknown> = {
  pageNo: number;
  pageSize: number;
  from: QueryFrom;
  lastItem: T | null;
};
export type PageResult<T> = T[] | { list: T[]; total?: number; noMore?: boolean };
export type Query<T extends Last, Last = T> = (
  params: PageParams<Last>,
) => PageResult<T> | Promise<PageResult<T>>;
export type PagingResult<T> = { totalList: T[]; noMore: boolean };
export type LoadingStatus = 'default' | 'loading' | 'no-more' | 'fail';
export type PagingState<T> = PagingResult<T> & {
  pageNo: number;
  total?: number;
  loading: boolean;
  refreshing: boolean;
  error?: unknown;
};

export type PagingCompletion<T> = {
  setLocalPaging: (data: readonly T[], success?: boolean) => Promise<PagingResult<T>>;
  complete: (list?: T[] | false, success?: boolean) => Promise<PagingResult<T>>;
  completeByTotal: (list: T[], total: number, success?: boolean) => Promise<PagingResult<T>>;
  completeByNoMore: (list: T[], noMore: boolean, success?: boolean) => Promise<PagingResult<T>>;
  completeByError: (error: unknown) => Promise<PagingResult<T>>;
  completeByKey: (list: T[], key: unknown, success?: boolean) => Promise<PagingResult<T>>;
};

export type OnQuery<T> = (
  pageNo: number,
  pageSize: number,
  completion: PagingCompletion<T>,
  from: QueryFrom,
  lastItem: T | null,
) => void | Promise<unknown>;

export type ZPagingRef<T> = PagingCompletion<T> & {
  reload: (animate?: boolean) => Promise<PagingResult<T>>;
  refresh: () => Promise<PagingResult<T>>;
  refreshToPage: (pageNo: number) => Promise<PagingResult<T>>;
  doLoadMore: (from?: 'click' | 'toBottom') => Promise<PagingResult<T>>;
  doChatRecordLoadMore: () => Promise<PagingResult<T>>;
  retry: () => Promise<PagingResult<T>>;
  getState: () => PagingState<T>;
  getVersion: () => string;
  clear: () => void;
  resetTotalData: (data: readonly T[]) => void;
  insertItem: (index: number, item: T) => void;
  updateItem: (index: number, item: T) => void;
  removeItem: (index: number) => void;
  addDataFromTop: (data: T | readonly T[], toTop?: boolean, animated?: boolean) => void;
  addChatRecordData: (data: T | readonly T[], toBottom?: boolean, animated?: boolean) => void;
  updateCache: () => Promise<void>;
  endRefresh: () => void;
  closeF2: () => void;
  updateCustomRefresherHeight: (height: number) => void;
  scrollToTop: (animated?: boolean) => void;
  scrollToBottom: (animated?: boolean) => void;
  scrollToOffset: FlatList<T>['scrollToOffset'];
  scrollToIndex: FlatList<T>['scrollToIndex'];
  scrollToY: (y: number, offset?: number, animated?: boolean) => void;
  scrollToX: (x: number, offset?: number, animated?: boolean) => void;
  scrollIntoViewByIndex: (index: number, offset?: number, animated?: boolean) => void;
  scrollIntoViewById: (id: string, offset?: number, animated?: boolean) => boolean;
  scrollIntoViewByNodeTop: (top: number, offset?: number, animated?: boolean) => void;
  doInsertVirtualListItem: (item: T, index: number) => void;
  didUpdateVirtualListCell: (index: number) => void;
  didDeleteVirtualListCell: (index: number) => void;
  updateVirtualListRender: () => void;
  addKeyboardHeightChangeListener: () => void;
  updatePageScrollTop: (offset: number) => void;
  onPageScroll: NonNullable<FlatListProps<T>['onScroll']>;
  pageReachBottom: () => void;
};

export type PagingStorage = {
  getItem: (key: string) => string | null | Promise<string | null>;
  setItem: (key: string, value: string) => void | Promise<void>;
  removeItem: (key: string) => void | Promise<void>;
};
export type PagingInterceptor = {
  request?: (params: PageParams & Record<string, unknown>) => PageParams & Record<string, unknown>;
  response?: (
    result: unknown,
    params: PageParams,
  ) => PageResult<unknown> | Promise<PageResult<unknown>>;
};
export type PagingLocale = 'zh-Hans' | 'zh-Hant' | 'en' | 'system';
export type PagingText = {
  loadingText: string;
  emptyText: string;
  errorText: string;
  reloadText: string;
  loadMoreText: string;
  loadingMoreText: string;
  loadMoreErrorText: string;
  noMoreText: string;
  updateTimeText: string;
  backToTopText: string;
  pullText: string;
  releaseText: string;
  refreshingText: string;
  refreshCompleteText: string;
  secondFloorText: string;
};
export type PagingConfig = Partial<PagingText> & {
  auto?: boolean;
  defaultPageNo?: number;
  pageSize?: number;
  refreshEnabled?: boolean;
  loadMoreEnabled?: boolean;
  showUpdateTime?: boolean;
  showBackToTop?: boolean;
  backToTopThreshold?: number;
  backToTopBottom?: number;
  backToTopAnimated?: boolean;
  backToTopImage?: ImageSourcePropType;
  backToTopStyle?: StyleProp<ViewStyle>;
  autoLoadMore?: boolean;
  insideMore?: boolean;
  hideNoMoreInside?: boolean;
  hideNoMoreByLimit?: number;
  showNoMore?: boolean;
  showLoadMoreButton?: boolean;
  loadMoreDefaultAsLoading?: boolean;
  localPagingLoadingTime?: number;
  autoScrollToTopWhenReload?: boolean;
  autoCleanListWhenReload?: boolean;
  showRefreshWhenReload?: boolean;
  showLoadingMoreWhenReload?: boolean;
  delay?: number;
  minDelay?: number;
  concat?: boolean;
  callNetworkReject?: boolean;
  cacheMode?: 'default' | 'always' | 'restore';
  storage?: PagingStorage;
  interceptor?: PagingInterceptor;
  locale?: PagingLocale;
  theme?: 'light' | 'dark' | 'system';
  emptyImage?: ImageSourcePropType;
  errorImage?: ImageSourcePropType;
  emptyStyle?: StyleProp<ViewStyle>;
  showEmptyReload?: boolean;
  hideEmpty?: boolean;
  fullScreenLoading?: boolean;
  showLoadingWhenReload?: boolean;
  useCustomRefresh?: boolean;
  refreshThreshold?: number;
  refreshPullRate?: number;
  refreshOutRate?: number;
  refreshMaxAngle?: number;
  refreshCompleteDelay?: number;
  refreshDuration?: number;
  refreshVibrate?: boolean;
  refreshingScrollable?: boolean;
  refreshCompleteScrollable?: boolean;
  refreshCompleteDuration?: number;
  reloadWhenRefresh?: boolean;
  secondFloorThreshold?: number;
  secondFloorDuration?: number;
  showSecondFloor?: boolean;
  autoHideKeyboardWhenChat?: boolean;
  autoAdjustPositionWhenChat?: boolean;
  autoToBottomWhenChat?: boolean;
  chatAdjustPositionOffset?: number;
  showChatLoadingWhenReload?: boolean;
  chatLoadingMoreDefaultAsLoading?: boolean;
};

export type RefreshState = {
  distance: number;
  progress: number;
  status: 'pulling' | 'ready' | 'refreshing' | 'complete' | 'secondFloor';
};

type Slot = () => ReactElement | null;
type ErrorSlot = (props: { retry: () => void; error: unknown }) => ReactElement | null;
type Source<T extends Last, Last> =
  | { query: Query<T, Last>; fetch?: never; onQuery?: never; localData?: never }
  | {
      fetch: (params: PageParams<T> & Record<string, unknown>) => unknown;
      query?: never;
      onQuery?: never;
      localData?: never;
    }
  | { onQuery: OnQuery<T>; query?: never; fetch?: never; localData?: never }
  | { localData: readonly T[]; query?: never; onQuery?: never; fetch?: never }
  | (({ auto: false } | { layoutOnly: true } | { refresherOnly: true }) & {
      query?: never;
      fetch?: never;
      onQuery?: never;
      localData?: never;
    });

export type PagingEvents<T> = {
  onListChange?: (list: T[]) => void;
  onRefresh?: (endRefresh: () => void) => void | Promise<unknown>;
  onRefreshEnd?: (success: boolean) => void;
  onRestore?: () => void;
  onRefreshStatusChange?: (status: RefreshState['status']) => void;
  onRefreshTouchStart?: (y: number) => void;
  onRefreshTouchMove?: (distance: number) => void;
  onRefreshTouchEnd?: (distance: number) => void;
  onSecondFloorChange?: (open: boolean) => void;
  onLoadMoreStatusChange?: (status: LoadingStatus) => void;
  onLoadFailedChange?: (failed: boolean, error?: unknown) => void;
  onBackToTopPress?: () => boolean | void;
  onEmptyPress?: () => void;
  onEmptyReload?: () => boolean | void;
  onReachTop?: () => void;
  onReachBottom?: () => void;
  onScrollDirectionChange?: (direction: 'up' | 'down') => void;
  onTouchDirectionChange?: (direction: 'up' | 'down') => void;
  onScrollTopChange?: (offset: number) => void;
  onContentHeightChanged?: (height: number) => void;
  onKeyboardHeightChange?: (height: number) => void;
  onHideKeyboard?: () => void;
  onCacheError?: (error: unknown) => void;
  onVirtualListChange?: (visible: T[]) => void;
  onVirtualPlaceholderTopHeight?: (height: number) => void;
  onItemPress?: (item: T, index: number) => void;
};

export type ZPagingProps<T extends Last, Last = T> = Omit<
  FlatListProps<T>,
  | 'data'
  | 'refreshing'
  | 'onRefresh'
  | 'refreshControl'
  | 'onEndReached'
  | 'ListEmptyComponent'
  | 'children'
  | 'renderItem'
> &
  PagingConfig &
  PagingEvents<T> &
  Source<T, Last> & {
    renderItem?: FlatListProps<T>['renderItem'];
    ref?: Ref<ZPagingRef<T>>;
    queryKey?: readonly unknown[];
    dataKey?: unknown;
    fetchParams?: Record<string, unknown>;
    cacheKey?: string;
    refreshUpdateTimeKey?: string;
    chatMode?: boolean;
    masonry?: boolean;
    getItemHeight?: (item: T, index: number, columnWidth: number) => number;
    estimatedItemHeight?: number;
    layoutOnly?: boolean;
    refresherOnly?: boolean;
    usePageScroll?: boolean;
    pageScrollRef?: React.RefObject<React.ComponentRef<
      typeof import('react-native').ScrollView
    > | null>;
    children?: ReactNode;
    renderTop?: Slot;
    renderBottom?: Slot;
    renderLeft?: Slot;
    renderRight?: Slot;
    renderHeader?: (props: { total?: number }) => ReactElement | null;
    renderLoading?: Slot;
    renderEmpty?: Slot;
    renderError?: ErrorSlot;
    renderLoadMore?: (props: { loadMore: () => void }) => ReactElement | null;
    renderLoadingMore?: Slot;
    renderLoadMoreError?: ErrorSlot;
    renderNoMore?: Slot;
    renderRefresh?: (state: RefreshState) => ReactElement | null;
    renderRefreshComplete?: Slot;
    renderSecondFloor?: (props: { close: () => void }) => ReactElement | null;
    renderSecondFloorHint?: Slot;
    renderBackToTop?: (props: { scrollToTop: () => void }) => ReactElement | null;
    renderChatLoading?: (props: {
      status: LoadingStatus;
      loadMore: () => void;
      retry: () => void;
    }) => ReactElement | null;
    renderChatNoMore?: Slot;
  };
