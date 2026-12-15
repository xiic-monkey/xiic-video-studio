import { useEffect, useState } from 'react';
import { assetThumbUrl, assetUrl } from '../services/tauri';
import { useStudioStore } from '../stores/studioStore';

/** 后端 grant URL 约 10 分钟过期：本地缓存留出余量，8 分钟后重新获取。 */
const CACHE_TTL_MS = 8 * 60 * 1000;

interface CachedAssetUrl {
  url: string;
  expiresAt: number;
}

const cache = new Map<string, CachedAssetUrl>();
const thumbCache = new Map<string, CachedAssetUrl>();

export function useAssetUrl(assetId?: string, projectId?: string): string | undefined {
  const currentProjectId = useStudioStore((state) => state.currentProjectId);
  const scope = projectId ?? currentProjectId;
  const cacheKey = scope && assetId ? `${scope}:${assetId}` : undefined;
  const [state, setState] = useState<{ id?: string; url?: string }>(() => ({
    id: assetId,
    url: cacheKey ? cache.get(cacheKey)?.url : undefined,
  }));

  useEffect(() => {
    if (!assetId) {
      setState({ id: undefined, url: undefined });
      return;
    }
    const cached = cacheKey ? cache.get(cacheKey) : undefined;
    // 过期缓存先展示旧值可以接受，但必须继续发起刷新拿到新 grant。
    if (cached) setState({ id: assetId, url: cached.url });
    if (cached && cached.expiresAt > Date.now()) return;
    let alive = true;
    if (!scope) return undefined;
    assetUrl(scope, assetId)
      .then((value) => {
        if (!value) return;
        if (cacheKey) cache.set(cacheKey, { url: value, expiresAt: Date.now() + CACHE_TTL_MS });
        if (alive) setState({ id: assetId, url: value });
      })
      .catch(() => {
        // 刷新失败（例如旧 grant 已失效）：丢掉缓存项，下次挂载或切换时重新获取。
        if (cacheKey) cache.delete(cacheKey);
      });
    return () => { alive = false; };
  }, [assetId, scope, cacheKey]);

  if (!assetId) return undefined;
  if (state.id === assetId) return state.url;
  return cacheKey ? cache.get(cacheKey)?.url : undefined;
}

/**
 * 缩略图地址（带 grant 过期刷新）。
 *
 * 缩略图同样走 10 分钟过期的 grant：缓存 8 分钟，过期后自动重新取地址，
 * 避免长时间打开的弹窗 / 反复切换节点时拿着过期地址裂图。
 */
export function useAssetThumbUrl(assetId?: string, projectId?: string): string | undefined {
  const currentProjectId = useStudioStore((state) => state.currentProjectId);
  const scope = projectId ?? currentProjectId;
  const cacheKey = scope && assetId ? `${scope}:${assetId}` : undefined;
  const [state, setState] = useState<{ id?: string; url?: string }>(() => ({
    id: assetId,
    url: cacheKey ? thumbCache.get(cacheKey)?.url : undefined,
  }));

  useEffect(() => {
    if (!assetId || !scope || !cacheKey) {
      setState({ id: assetId, url: undefined });
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      const cached = thumbCache.get(cacheKey);
      if (cached) {
        // 过期缓存先展示旧值可以接受，但必须继续发起刷新拿到新 grant。
        setState({ id: assetId, url: cached.url });
        const remaining = cached.expiresAt - Date.now();
        if (remaining > 0) {
          timer = setTimeout(load, remaining);
          return;
        }
      }
      assetThumbUrl(scope, assetId)
        .then((value) => {
          if (!alive || !value) return;
          thumbCache.set(cacheKey, { url: value, expiresAt: Date.now() + CACHE_TTL_MS });
          setState({ id: assetId, url: value });
          timer = setTimeout(load, CACHE_TTL_MS);
        })
        .catch(() => {
          // 刷新失败（例如旧 grant 已失效）：丢掉缓存项，下次挂载或切换时重新获取。
          thumbCache.delete(cacheKey);
        });
    };
    load();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [assetId, scope, cacheKey]);

  if (!assetId) return undefined;
  if (state.id === assetId) return state.url;
  return cacheKey ? thumbCache.get(cacheKey)?.url : undefined;
}
