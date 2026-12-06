import { useState } from 'react';
import { Image as ImageIcon, Plus, X } from 'lucide-react';
import { AssetPickerDialog } from '../../ui/AssetPickerDialog';

/**
 * 参考图选择器。
 *
 * 挂的是项目素材库里已有的图：主体版本要能显示「这一版长什么样」，
 * 用户得先有图，所以这里只提供挑选，不提供上传 ——
 * 上传在素材节点里做，主体库只引用。
 */
export function ReferencePicker({ projectId, assetIds, onChange }: { projectId?: string; assetIds: string[]; onChange: (assetIds: string[]) => void }) {
  const [picking, setPicking] = useState(false);
  return (
    <div className="reference-picker">
      <div className="reference-picker-head">
        <span>参考图</span>
        <button type="button" className="studio-button secondary" onClick={() => setPicking(true)} disabled={!projectId}>
          <Plus size={12} /> 添加
        </button>
      </div>
      {assetIds.length > 0 && (
        <ul className="reference-picker-list">
          {assetIds.map((assetId) => (
            <li key={assetId}>
              <ImageIcon size={12} />
              <span title={assetId}>{assetId}</span>
              <button
                type="button"
                aria-label={`移除参考图 ${assetId}`}
                title="移除这张参考图"
                onClick={() => onChange(assetIds.filter((item) => item !== assetId))}
              >
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <AssetPickerDialog
        open={picking}
        projectId={projectId}
        kind="image"
        title="选择参考图"
        onClose={() => setPicking(false)}
        onPick={(asset) => { if (!assetIds.includes(asset.id)) onChange([...assetIds, asset.id]); }}
      />
    </div>
  );
}
