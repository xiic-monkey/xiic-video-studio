import { onAssetCreated, onRunUpdated } from '../services/events';
import { useAssetStore } from '../stores/assetStore';
import { useRunStore } from '../stores/runStore';
import { applyNodeOutput } from './scriptWriteBack';

export async function attachRunEvents(): Promise<() => void> {
  const unlisteners = await Promise.all([
    onRunUpdated((event) => {
      const store = useRunStore.getState();
      store.upsertRun(event.run);
      store.mergeAssets(event.assets);
      // 产物同时进资产库：生成过的东西都要能在资产库里找到。
      event.assets.forEach((asset) => useAssetStore.getState().upsert(asset));
      void applyNodeOutput(event.run);
    }),
    onAssetCreated((asset) => {
      useRunStore.getState().mergeAssets([asset]);
      useAssetStore.getState().upsert(asset);
    }),
  ]);
  return () => {
    for (const unlisten of unlisteners) unlisten();
  };
}
