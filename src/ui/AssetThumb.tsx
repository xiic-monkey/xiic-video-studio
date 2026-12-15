import type { ReactNode } from 'react';
import { useAssetThumbUrl } from '../nodes/useAssetUrl';

interface AssetThumbProps {
  projectId?: string;
  assetId: string;
  alt?: string;
  className?: string;
  /** 缩略图地址还没取到时的占位内容。 */
  fallback?: ReactNode;
  children?: ReactNode;
}

/** 素材缩略图：统一走带 TTL 的 grant 缓存，过期后自动换新地址。 */
export function AssetThumb({ projectId, assetId, alt = '', className, fallback = null, children }: AssetThumbProps) {
  const url = useAssetThumbUrl(assetId, projectId);
  return (
    <>
      {url ? <img src={url} alt={alt} className={className} /> : fallback}
      {children}
    </>
  );
}
