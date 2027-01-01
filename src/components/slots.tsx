import { isValidElement, type ComponentType } from 'react';
import { type FlatListProps, Pressable, View } from 'react-native';
import { Status } from './Status.js';
import { moreStatus, type Page } from '../usePaging.js';
import type { PagingText, ZPagingProps } from '../types.js';

export function slot(Component: FlatListProps<unknown>['ListHeaderComponent']) {
  if (!Component || isValidElement(Component)) return Component;
  const Slot = Component as ComponentType;
  return <Slot />;
}

type Options<T> = ZPagingProps<T> & PagingText;

export function renderStatus<T>(
  p: Options<T>,
  page: Page<T>,
  inside: boolean,
  loadMore: () => void,
  retry: () => void,
  reload: () => void,
) {
  const hasItems = page.items.length > 0;
  const error = page.failure && { error: page.failure.error, retry };
  const reason =
    error?.error instanceof Error && error.error.name === 'PagingError'
      ? error.error.message
      : undefined;
  const moreFailed = page.failure?.job.from === 'load-more';
  const emptyWithMore = page.emptyPage && !page.noMore && p.loadMoreEnabled !== false;
  const loading = page.loading === 'initial' || page.loading === 'refresh';
  const showLoading = loading && (!hasItems || p.showLoadingWhenReload);
  const renderLoading = () =>
    p.renderLoading ? p.renderLoading() : <Status loading text={p.loadingText} />;
  function failure() {
    if (!error) return null;
    if (p.renderError) return p.renderError(error);
    const message = reason ?? p.errorText;
    return (
      <Status
        text={message}
        style={p.emptyStyle}
        illustration="error"
        image={p.errorImage}
        onPress={() => {
          if (p.onEmptyReload?.() !== false) retry();
        }}
      />
    );
  }
  function empty() {
    if (p.refresherOnly || hasItems || (emptyWithMore && (page.loading === 'more' || moreFailed)))
      return null;
    if (showLoading) return p.fullScreenLoading ? null : renderLoading();
    if (error) return failure();
    if (p.hideEmpty || page.pageNo < (p.defaultPageNo ?? 1)) return null;
    if (p.renderEmpty) return p.renderEmpty();
    return (
      <View>
        <Status
          text={p.emptyText}
          style={p.emptyStyle}
          illustration="empty"
          image={p.emptyImage}
          onPress={p.onEmptyPress}
        />
        {p.showEmptyReload && (
          <Status
            text={p.reloadText}
            onPress={() => {
              if (p.onEmptyReload?.() !== false) reload();
            }}
          />
        )}
      </View>
    );
  }
  function footer() {
    if (p.refresherOnly || p.loadMoreEnabled === false) return null;
    const pending =
      page.loading === 'more' ||
      (loading && (p.showLoadingMoreWhenReload || (p.chatMode && p.showChatLoadingWhenReload)));
    if (!hasItems && !pending && !emptyWithMore) return null;
    if ((loading && !pending) || (error && !moreFailed)) return null;
    if (!pending && page.noMore && !moreFailed) {
      if (
        p.showNoMore === false ||
        (inside && p.hideNoMoreInside) ||
        page.items.length < (p.hideNoMoreByLimit ?? 0)
      )
        return null;
      if (p.chatMode && p.renderChatNoMore) return p.renderChatNoMore();
      return p.renderNoMore ? p.renderNoMore() : <Status text={p.noMoreText} />;
    }
    if (p.chatMode && p.renderChatLoading)
      return p.renderChatLoading({
        status: pending ? 'loading' : moreStatus(page),
        loadMore,
        retry,
      });
    if (error && moreFailed)
      return p.renderLoadMoreError ? (
        p.renderLoadMoreError(error)
      ) : (
        <Status text={reason ?? p.loadMoreErrorText} onPress={retry} />
      );
    const asLoading = p.chatMode ? p.chatLoadingMoreDefaultAsLoading : p.loadMoreDefaultAsLoading;
    if (pending || (asLoading && p.autoLoadMore !== false && !page.emptyPage))
      return p.renderLoadingMore ? (
        p.renderLoadingMore()
      ) : (
        <Status loading text={p.loadingMoreText} />
      );
    if (p.showLoadMoreButton === false) return null;
    return p.renderLoadMore ? (
      p.renderLoadMore({ loadMore })
    ) : (
      <Status text={p.loadMoreText} onPress={loadMore} />
    );
  }
  const heading =
    hasItems && !moreFailed && error
      ? failure()
      : hasItems && showLoading && !p.fullScreenLoading
        ? renderLoading()
        : null;
  return {
    heading,
    empty: empty(),
    footer: footer(),
    overlay: p.fullScreenLoading && showLoading && !p.refresherOnly ? renderLoading() : null,
  };
}

export function renderRow<T>(p: Options<T>): FlatListProps<T>['renderItem'] {
  if (!p.onItemPress) return p.renderItem;
  return (info) => (
    <Pressable onPress={() => p.onItemPress?.(info.item, info.index)}>
      {p.renderItem?.(info)}
    </Pressable>
  );
}
