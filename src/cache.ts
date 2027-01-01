import type { PagingStorage } from './types.js';

export type Snapshot<T> = {
  items: T[];
  pageNo: number;
  received: number;
  noMore: boolean;
  total?: number;
  updatedAt?: number;
  emptyPage?: boolean;
};

type Entry = { name: string; data: Snapshot<unknown> };
type Cache = Map<string, Entry>;
const memory: Cache = new Map();
const times = new Map<string, number>();
const storageKey = '@react-native-z-paging/v2';
const queue = new WeakMap<PagingStorage, Promise<unknown>>();

// 同一个适配器上的读、改、写顺序执行，避免两个列表并行更新时互相覆盖。
function access<R>(storage: PagingStorage, work: () => Promise<R>) {
  const next = (queue.get(storage) ?? Promise.resolve()).then(work, work);
  queue.set(storage, next);
  return next;
}

async function readEntries(storage: PagingStorage): Promise<Cache> {
  const value = await storage.getItem(storageKey);
  if (!value) return new Map();
  try {
    const cache: Cache = new Map(JSON.parse(value));
    for (const [key, entry] of cache) {
      const data = entry?.data;
      if (
        !Array.isArray(data?.items) ||
        !Number.isInteger(data.pageNo) ||
        !Number.isInteger(data.received) ||
        typeof data.noMore !== 'boolean'
      )
        cache.delete(key);
    }
    return cache;
  } catch {
    await storage.removeItem(storageKey);
    return new Map();
  }
}

function changeCache(change: (cache: Cache) => void, storage?: PagingStorage) {
  if (!storage) {
    change(memory);
    return Promise.resolve();
  }
  return access(storage, async () => {
    const cache = await readEntries(storage);
    change(cache);
    if (cache.size) await storage.setItem(storageKey, JSON.stringify([...cache]));
    else await storage.removeItem(storageKey);
  });
}

export function clearPagingCache(name?: string, storage?: PagingStorage) {
  return changeCache((cache) => {
    if (name === undefined) return cache.clear();
    for (const [key, entry] of cache) if (entry.name === name) cache.delete(key);
  }, storage);
}

export function readCache<T>(key: string, storage?: PagingStorage) {
  const get = (cache: Cache) => cache.get(key)?.data as Snapshot<T> | undefined;
  return storage ? access(storage, async () => get(await readEntries(storage))) : get(memory);
}

export function writeCache<T>(
  key: string,
  name: string,
  data: Snapshot<T>,
  storage?: PagingStorage,
) {
  return changeCache((cache) => {
    cache.delete(key);
    cache.set(key, { name, data });
    if (cache.size > 20) cache.delete(cache.keys().next().value!);
  }, storage);
}

export function readTime(name: string, storage?: PagingStorage) {
  if (!storage) return times.get(name);
  return access(
    storage,
    async () => Number(await storage.getItem(storageKey + '/time/' + name)) || undefined,
  );
}

export function saveTime(name: string, time: number, storage?: PagingStorage) {
  if (!storage) {
    times.set(name, time);
    return Promise.resolve();
  }
  return access(storage, async () => {
    await storage.setItem(storageKey + '/time/' + name, String(time));
  });
}
