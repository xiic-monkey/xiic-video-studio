import { useEffect } from 'react';
import { useStore } from '@xyflow/react';
import { recordMeasured } from './mapping';

/**
 * 把 React Flow 内部量出的节点尺寸写回给 userNode。
 *
 * React Flow 只把实测尺寸写进内部节点，MiniMap 读的却是 userNode，
 * 于是小地图算不出包围盒。这里订阅内部 store，把尺寸同步到
 * `mapping.ts` 的缓存，`toFlowNodes` 下次构建 userNode 时带上 `measured`。
 */
interface MeasuredSize {
  id: string;
  width?: number;
  height?: number;
}

/** useStore 默认按 Object.is 比较；selector 每次都造新数组，必须自己按值比。 */
function sameSizes(a: MeasuredSize[], b: MeasuredSize[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].id !== b[i].id || a[i].width !== b[i].width || a[i].height !== b[i].height) return false;
  }
  return true;
}

export function MeasuredSync() {
  const sizes = useStore(
    (s) => Array.from(s.nodeLookup.values()).map((n): MeasuredSize => ({
      id: n.id,
      width: n.measured?.width,
      height: n.measured?.height,
    })),
    sameSizes,
  );
  useEffect(() => {
    for (const size of sizes) {
      if (size.width && size.height) recordMeasured(size.id, size.width, size.height);
    }
  }, [sizes]);
  return null;
}
