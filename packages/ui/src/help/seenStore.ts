import { readStorage, writeStorage } from '../storage';
import type { SeenStore } from './types';

/** 默认存储：localStorage（只是个版本号，不是凭证）；别的标签页写入经 storage 事件同步 */
export function localSeenStore(key: string): SeenStore {
  return {
    get: () => readStorage(key),
    set: (v) => writeStorage(key, v),
    subscribe: (cb) => {
      const onStorage = (e: StorageEvent): void => { if (e.key === null || e.key === key) cb(); };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    },
  };
}
