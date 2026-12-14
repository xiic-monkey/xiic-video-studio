import { create } from 'zustand';

interface AssetLibraryState {
  /** 抽屉是否打开。 */
  open: boolean;
  /** 打开后要选中的素材：节点右键「在资产库中查看」用。 */
  focusAssetId?: string;
  /** 打开抽屉，可选地定位到某一条素材。 */
  show(focusAssetId?: string): void;
  /** 清除一次性定位目标：应用过一次后调用，避免资产列表更新时重复重置选中与筛选。 */
  clearFocus(): void;
  close(): void;
}

/**
 * 资产库抽屉的开关状态。
 *
 * 放在 store 里是因为两个地方都要动它：左栏入口负责打开，
 * 画布节点右键「在资产库中查看」也要打开它并定位到某一条。
 */
export const useAssetLibraryStore = create<AssetLibraryState>((set) => ({
  open: false,
  focusAssetId: undefined,
  show(focusAssetId) {
    set({ open: true, focusAssetId });
  },
  clearFocus() {
    set({ focusAssetId: undefined });
  },
  close() {
    set({ open: false, focusAssetId: undefined });
  },
}));
