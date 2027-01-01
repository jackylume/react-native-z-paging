import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { readCache, readTime, saveTime, writeCache, type Snapshot } from './cache.js';
import type {
  LoadingStatus,
  PageParams,
  PageResult,
  PagingCompletion,
  PagingResult,
  QueryFrom,
  ZPagingProps,
} from './types.js';

type Job = { from: QueryFrom; target: number; animate?: boolean };
export type Page<T> = Snapshot<T> & {
  loading?: 'initial' | 'refresh' | 'more';
  animate?: boolean;
  completedRefresh?: { success: boolean };
  failure?: { job: Job; error: unknown };
};
type Options<T> = ZPagingProps<T> & {
  defaultPageNo: number;
  pageSize: number;
  identity: string;
  manualQueueRef: RefObject<Promise<void>>;
  onReloadTop: () => void;
};

type Request<T> = {
  job: Job;
  promise: Promise<PagingResult<T>>;
  resolve: (result: PagingResult<T>) => void;
  timer?: ReturnType<typeof setTimeout>;
  completion?: PagingCompletion<T>;
  awaitingRefresh?: boolean;
};

function result<T>(page: Page<T>): PagingResult<T> {
  return { totalList: page.items, noMore: page.noMore };
}

export function moreStatus<T>(page: Page<T>): LoadingStatus {
  if (page.loading === 'more') return 'loading';
  if (page.failure?.job.from === 'load-more') return 'fail';
  return page.noMore ? 'no-more' : 'default';
}

export function usePaging<T>(options: Options<T>) {
  const {
    pageSize,
    defaultPageNo: first,
    localData,
    query,
    onQuery,
    fetch,
    manualQueueRef,
    identity,
    storage,
    cacheMode = 'default',
    refreshUpdateTimeKey,
  } = options;
  const auto = options.auto !== false && !options.layoutOnly && !options.refresherOnly;
  const cacheKey = localData ? undefined : options.cacheKey;
  const remote = !!(query || onQuery || fetch);
  const empty = (): Page<T> => ({ items: [], received: 0, pageNo: first - 1, noMore: false });
  const [page, setPage] = useState<Page<T>>(() => ({
    ...empty(),
    loading: auto ? 'initial' : undefined,
  }));
  const current = useRef(page);
  const latest = useRef(options);
  const active = useRef<Request<T> | null>(null);
  const local = useRef(localData);
  const generation = useRef(0);
  const inserted = useRef(0);
  const mounted = useRef(false);
  const cachedFirstPage = useRef(false);
  useLayoutEffect(() => {
    latest.current = options;
  });

  function update(next: Page<T>) {
    if (!mounted.current) return;
    const prev = current.current;
    current.current = next;
    setPage(next);
    const callbacks = latest.current;
    if (next.loading === 'refresh' && next.animate && prev.loading !== 'refresh')
      callbacks.onRefreshStatusChange?.('refreshing');
    if (prev.items !== next.items) callbacks.onListChange?.(next.items);
    if (!!prev.failure !== !!next.failure)
      callbacks.onLoadFailedChange?.(!!next.failure, next.failure?.error);
    if (moreStatus(prev) !== moreStatus(next)) callbacks.onLoadMoreStatusChange?.(moreStatus(next));
  }

  function cancel() {
    const request = active.current;
    if (!request) return;
    active.current = null;
    clearTimeout(request.timer);
    request.resolve(result(current.current));
  }

  function recordUpdateTime() {
    const now = Date.now();
    if (refreshUpdateTimeKey) void saveTime(refreshUpdateTimeKey, now, storage).catch(cacheError);
    return now;
  }
  function stopRefresh(request = active.current) {
    if (!request || active.current !== request || current.current.loading !== 'refresh') return;
    cancel();
    update({
      ...current.current,
      updatedAt: recordUpdateTime(),
      loading: undefined,
      animate: false,
      completedRefresh: { success: true },
    });
    latest.current.onRefreshEnd?.(true);
  }

  function store(snapshot: Snapshot<T>) {
    if (!mounted.current || !cacheKey || local.current) return Promise.resolve();
    const { items, total, received, pageNo, noMore, updatedAt, emptyPage } = snapshot;
    const data =
      cacheMode === 'restore'
        ? { items, total, received, pageNo, noMore, updatedAt, emptyPage }
        : {
            items: items.slice(0, pageSize),
            total,
            received: Math.min(pageSize, received),
            pageNo: first,
            noMore: noMore && items.length <= pageSize,
            updatedAt,
            emptyPage: items.length === 0,
          };
    const write = writeCache(identity, cacheKey, data, storage);
    void write.catch(cacheError);
    return write;
  }

  function cacheError(error: unknown) {
    if (mounted.current) latest.current.onCacheError?.(error);
  }
  function idle() {
    return Promise.resolve(result(current.current));
  }

  function load(job: Job, replacement?: readonly T[]): Promise<PagingResult<T>> {
    const { from, target } = job;
    const more = from === 'load-more';
    const pull = from === 'user-pull-down';
    const standalone = pull && (options.refresherOnly || options.reloadWhenRefresh === false);
    if (
      !mounted.current ||
      options.layoutOnly ||
      (!standalone && !remote && !local.current && !replacement)
    )
      return idle();
    // onRefresh 允许把这次下拉交给 reload 或范围刷新，不能等待自己返回的 Promise。
    const handoff = active.current?.awaitingRefresh && (from === 'reload' || from === 'refresh');
    if (!handoff && active.current && (more || active.current.job.from !== 'load-more'))
      return active.current.promise;
    const animate = pull || !!handoff || job.animate === true;
    cancel();
    generation.current++;
    const before = current.current;
    const originalInserts = before.pageNo < first ? 0 : inserted.current;
    const pageNo = more ? target : first;
    const size = more ? pageSize : (target - first + 1) * pageSize;
    const started = Date.now();
    let resolve!: Request<T>['resolve'];
    let reject!: (error: unknown) => void;
    const promise = new Promise<PagingResult<T>>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    // 事件触发的请求可以不 await，主动调用仍能通过 await/catch 处理失败。
    void promise.catch(() => {});
    const request: Request<T> = { job, promise, resolve };
    active.current = request;
    const clean = from === 'reload' && options.autoCleanListWhenReload !== false;
    const loading = more ? 'more' : from === 'initial' ? 'initial' : 'refresh';
    update({
      ...before,
      ...(clean
        ? { items: [], received: 0, total: undefined, pageNo: first - 1, noMore: false }
        : {}),
      loading,
      animate,
      failure: undefined,
    });
    if (from === 'reload' && options.autoScrollToTopWhenReload !== false) options.onReloadTop();

    function finish(next: Page<T>, failed = false) {
      if (active.current !== request) return;
      active.current = null;
      update(
        loading === 'refresh' && animate
          ? { ...next, completedRefresh: { success: !failed } }
          : next,
      );
      if (loading === 'refresh') latest.current.onRefreshEnd?.(!failed);
      if (failed && options.callNetworkReject !== false) reject(next.failure?.error);
      else resolve(result(next));
    }

    function apply(value: PageResult<T>, localRows?: readonly T[]) {
      const { list, total, noMore } = Array.isArray(value) ? { list: value } : value;
      const prior = more ? before.received : 0;
      const rows = total == null || total < 0 ? list : list.slice(0, Math.max(0, total - prior));
      const received = prior + rows.length;
      const previous = current.current.items;
      const arrived = Math.max(0, inserted.current - originalInserts);
      const items = more
        ? options.concat === false
          ? rows
          : previous.concat(rows)
        : arrived
          ? previous.slice(0, arrived).concat(rows)
          : rows;
      if (!more) {
        local.current = localRows;
        inserted.current = arrived;
      }
      const updatedAt = more ? before.updatedAt : recordUpdateTime();
      const next: Snapshot<T> = {
        items,
        received,
        updatedAt,
        pageNo: more ? target : first + Math.max(0, Math.ceil(rows.length / pageSize) - 1),
        total:
          total == null || total < 0
            ? undefined
            : options.concat === false
              ? total
              : Math.max(0, total + items.length - received),
        noMore: noMore ?? (total == null || total < 0 ? rows.length < size : received >= total),
        emptyPage: !rows.length,
      };
      if (
        !localRows &&
        (cacheMode === 'restore' || (!more && (cacheMode === 'always' || !cachedFirstPage.current)))
      ) {
        cachedFirstPage.current = true;
        void store(next);
      }
      finish({ ...next, completedRefresh: before.completedRefresh });
    }

    let completed = false;
    function settle(work: () => void) {
      if (active.current !== request || completed) return promise;
      completed = true;
      const delay = options.delay || Math.max(0, (options.minDelay ?? 0) - (Date.now() - started));
      if (delay > 0)
        request.timer = setTimeout(() => {
          if (active.current === request) work();
        }, delay);
      else work();
      return promise;
    }

    function fail(error: unknown) {
      return settle(() =>
        finish(
          {
            ...current.current,
            loading: undefined,
            animate: false,
            failure: { job, error: typeof error === 'string' ? new Error(error) : error },
          },
          true,
        ),
      );
    }
    function complete(value: PageResult<T> | false, success = true) {
      if (value === false || !success) return fail(new Error('Query failed'));
      if (!Array.isArray(value) && !Array.isArray(value?.list))
        return fail(new TypeError('Expected a list'));
      return settle(() => apply(value));
    }
    function slice(data: readonly T[], success = true) {
      if (!success) {
        void fail(new Error('Query failed'));
        return;
      }
      const start = (pageNo - first) * pageSize;
      const commit = () =>
        settle(() => apply({ list: data.slice(start, start + size), total: data.length }, data));
      if (more && options.localPagingLoadingTime)
        request.timer = setTimeout(commit, options.localPagingLoadingTime);
      else void commit();
    }
    const context: PageParams<T> = {
      pageNo,
      pageSize: size,
      from,
      lastItem: before.items.at(-1) ?? null,
    };
    async function run() {
      if (pull) {
        request.awaitingRefresh = true;
        const callback = options.onRefresh?.(() => stopRefresh(request));
        if (standalone) {
          if (callback || !options.onRefresh) {
            await callback;
            stopRefresh(request);
          }
          return;
        }
        if (callback) await callback;
        request.awaitingRefresh = false;
        if (active.current !== request) return;
      }
      const data = replacement ?? (remote && !more ? undefined : local.current);
      if (data) {
        slice(data);
        return;
      }
      const raw = { ...options.fetchParams, ...context };
      const params = (options.interceptor?.request?.(raw) ?? raw) as PageParams<T> &
        Record<string, unknown>;
      if (query || fetch) {
        const value = await (query ? query(params) : fetch!(params));
        if (active.current !== request) return;
        const mapped = options.interceptor?.response
          ? await options.interceptor.response(value, params)
          : value;
        void complete(mapped as PageResult<T>);
      } else if (onQuery) {
        const invoke = async () => {
          if (active.current !== request) return;
          const completion: PagingCompletion<T> = {
            setLocalPaging: (data, success) => {
              if (active.current === request && !completed) slice(data, success);
              return promise;
            },
            complete: (list = [], success) => complete(list, success),
            completeByTotal: (list, total, success) => complete({ list, total }, success),
            completeByNoMore: (list, noMore, success) => complete({ list, noMore }, success),
            completeByError: (error) =>
              fail(
                typeof error === 'string'
                  ? Object.assign(new Error(error), { name: 'PagingError' })
                  : error,
              ),
            completeByKey: (list, key, success) => {
              const expected = options.dataKey ?? options.queryKey;
              return expected != null && JSON.stringify(expected) !== JSON.stringify(key)
                ? idle()
                : complete(list, success);
            },
          };
          request.completion = completion;
          await onQuery(params.pageNo, params.pageSize, completion, params.from, params.lastItem);
        };
        // 旧式 ref.complete 没有请求标识，等待上一次异步回调退出再复用 ref。
        if (onQuery.length < 3) {
          manualQueueRef.current = manualQueueRef.current.then(invoke).catch((error) => {
            void fail(error);
          });
        } else await invoke();
      }
    }
    void run().catch((error) => {
      void fail(error);
    });
    return promise;
  }

  async function start(stamp: number) {
    if (stamp !== generation.current) return;
    let cached: Snapshot<T> | undefined;
    let time: number | undefined;
    try {
      if (cacheKey) cached = await readCache<T>(identity, storage);
      if (refreshUpdateTimeKey) time = await readTime(refreshUpdateTimeKey, storage);
    } catch (error) {
      cacheError(error);
    }
    if (stamp !== generation.current) return;
    if (cached || time)
      update({
        ...current.current,
        ...cached,
        updatedAt: time ?? cached?.updatedAt,
        loading: undefined,
      });
    if (latest.current.auto === false || latest.current.refresherOnly) {
      if (current.current.loading) update({ ...current.current, loading: undefined });
    } else if (!cached || cacheMode !== 'restore')
      void loadRef.current({ from: 'initial', target: first });
  }
  function cleanup() {
    mounted.current = false;
    generation.current++;
    cancel();
  }
  // 重渲染时采用最新查询函数。auto 只控制自动首查，不中断已开始的请求。
  const previousAuto = useRef(auto);
  const startRef = useRef(start);
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    startRef.current = start;
    loadRef.current = load;
  });
  useLayoutEffect(() => {
    mounted.current = true;
    const stamp = ++generation.current;
    local.current = localData;
    inserted.current = 0;
    cachedFirstPage.current = false;
    if (current.current.pageNo >= first || current.current.failure) {
      update({
        items: [],
        received: 0,
        pageNo: first - 1,
        noMore: false,
        loading: latest.current.auto !== false ? 'initial' : undefined,
      });
    }
    void Promise.resolve().then(() => startRef.current(stamp));
    return cleanup;
  }, [localData, storage, first]);
  useLayoutEffect(() => {
    if (!previousAuto.current && auto && !active.current && current.current.pageNo < first) {
      const stamp = ++generation.current;
      void Promise.resolve().then(() => startRef.current(stamp));
    }
    previousAuto.current = auto;
  }, [auto, first]);

  function setLocalPaging(data: readonly T[], success = true) {
    const request = active.current;
    if (request?.completion) return request.completion.setLocalPaging(data, success);
    if (!success) return idle();
    cancel();
    return load({ from: 'initial', target: first }, data);
  }

  function clear() {
    generation.current++;
    cancel();
    inserted.current = 0;
    update({ ...empty(), pageNo: first, noMore: true });
  }

  function replace(items: T[]) {
    const last = current.current;
    const total =
      last.total == null ? undefined : Math.max(0, last.total + items.length - last.items.length);
    update({ ...last, items, total });
  }
  function edit(index: number, count: number, values: T[]) {
    const items = current.current.items.slice();
    if (!Number.isInteger(index) || index < 0 || index > items.length - count)
      throw new RangeError('Invalid index');
    items.splice(index, count, ...values);
    replace(items);
  }
  function prepend(data: T | readonly T[]) {
    const values = Array.isArray(data) ? data : [data as T];
    inserted.current += values.length;
    replace(values.concat(current.current.items));
  }

  function doLoadMore(from: 'click' | 'toBottom' = 'click') {
    const last = current.current;
    if (active.current?.job.from === 'load-more') return active.current.promise;
    if (
      last.pageNo < first ||
      last.noMore ||
      last.failure ||
      last.loading ||
      (from === 'toBottom' && last.emptyPage)
    )
      return idle();
    return load({ from: 'load-more', target: last.pageNo + 1 });
  }
  function refreshToPage(target: number) {
    if (!Number.isInteger(target) || target < first) throw new RangeError('Invalid pageNo');
    return load({ from: 'refresh', target });
  }
  function retry() {
    const failure = current.current.failure;
    return failure ? load(failure.job) : idle();
  }
  function getState() {
    const last = current.current;
    return {
      ...result(last),
      pageNo: Math.max(first, last.pageNo),
      total: last.total,
      loading: !!last.loading,
      refreshing: last.loading === 'refresh',
      error: last.failure?.error,
    };
  }
  return {
    page,
    pull: () => load({ from: 'user-pull-down', target: first }),
    prepend,
    actions: {
      getState,
      clear,
      reload: (animate = options.showRefreshWhenReload) =>
        load({ from: 'reload', target: first, animate }),
      refresh: () => refreshToPage(Math.max(first, current.current.pageNo)),
      refreshToPage,
      doLoadMore,
      retry,
      setLocalPaging,
      endRefresh: () => stopRefresh(),
      updateCache: () => store(current.current),
      resetTotalData: (items: readonly T[]) => replace([...items]),
      insertItem: (index: number, item: T) => edit(index, 0, [item]),
      updateItem: (index: number, item: T) => edit(index, 1, [item]),
      removeItem: (index: number) => edit(index, 1, []),
      complete: (list?: T[] | false, success?: boolean) =>
        active.current?.completion?.complete(list, success) ?? idle(),
      completeByTotal: (list: T[], total: number, success?: boolean) =>
        active.current?.completion?.completeByTotal(list, total, success) ?? idle(),
      completeByNoMore: (list: T[], noMore: boolean, success?: boolean) =>
        active.current?.completion?.completeByNoMore(list, noMore, success) ?? idle(),
      completeByKey: (list: T[], key: unknown, success?: boolean) =>
        active.current?.completion?.completeByKey(list, key, success) ?? idle(),
      completeByError: (error: unknown) =>
        active.current?.completion?.completeByError(error) ?? idle(),
    },
  };
}
