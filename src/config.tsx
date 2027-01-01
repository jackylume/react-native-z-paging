import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import type { PagingConfig, PagingLocale, PagingText } from './types.js';

export const PagingDefaults = createContext<PagingConfig>({});
export function ZPagingProvider({ value, children }: { value: PagingConfig; children: ReactNode }) {
  const parent = useContext(PagingDefaults);
  return <PagingDefaults value={{ ...parent, ...value }}>{children}</PagingDefaults>;
}

const messages: Record<Exclude<PagingLocale, 'system'>, PagingText> = {
  'zh-Hans': {
    loadingText: '加载中…',
    emptyText: '暂无数据',
    errorText: '加载失败，点击重试',
    reloadText: '重新加载',
    loadMoreText: '点击加载更多',
    loadingMoreText: '加载中…',
    loadMoreErrorText: '加载失败，点击重试',
    noMoreText: '没有更多了',
    updateTimeText: '上次更新',
    backToTopText: '返回顶部',
    pullText: '下拉刷新',
    releaseText: '松手刷新',
    refreshingText: '刷新中…',
    refreshCompleteText: '刷新完成',
    secondFloorText: '松手进入二楼',
  },
  'zh-Hant': {
    loadingText: '載入中…',
    emptyText: '暫無資料',
    errorText: '載入失敗，點擊重試',
    reloadText: '重新載入',
    loadMoreText: '點擊載入更多',
    loadingMoreText: '載入中…',
    loadMoreErrorText: '載入失敗，點擊重試',
    noMoreText: '沒有更多了',
    updateTimeText: '上次更新',
    backToTopText: '返回頂部',
    pullText: '下拉重新整理',
    releaseText: '放開重新整理',
    refreshingText: '更新中…',
    refreshCompleteText: '更新完成',
    secondFloorText: '放開進入二樓',
  },
  en: {
    loadingText: 'Loading…',
    emptyText: 'No results',
    errorText: 'Could not load. Tap to retry',
    reloadText: 'Reload',
    loadMoreText: 'Load more',
    loadingMoreText: 'Loading…',
    loadMoreErrorText: 'Could not load. Tap to retry',
    noMoreText: 'End of list',
    updateTimeText: 'Last updated',
    backToTopText: 'Back to top',
    pullText: 'Pull to refresh',
    releaseText: 'Release to refresh',
    refreshingText: 'Refreshing…',
    refreshCompleteText: 'Updated',
    secondFloorText: 'Release to open',
  },
};
export function resolveLocale(locale: PagingLocale = 'zh-Hans') {
  if (locale !== 'system') return locale;
  const language = Intl.DateTimeFormat().resolvedOptions().locale;
  if (!/^zh/i.test(language)) return 'en';
  return /Hant|TW|HK|MO/i.test(language) ? 'zh-Hant' : 'zh-Hans';
}
export function usePagingConfig<T extends PagingConfig>(props: T) {
  const defaults = useContext(PagingDefaults);
  const locale = resolveLocale(props.locale ?? defaults.locale);
  const theme = props.theme ?? defaults.theme;
  const system = useColorScheme();
  const dark = theme === 'system' ? system === 'dark' : theme === 'dark';
  return { ...messages[locale], ...defaults, ...props, locale, dark };
}
