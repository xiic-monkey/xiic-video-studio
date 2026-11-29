import { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { ProviderModelEntry } from '../services/tauri';
import { Dialog } from '../ui/Dialog';

interface ProviderModelPickerProps {
  open: boolean;
  /** 供应商返回的模型列表。 */
  models: ProviderModelEntry[];
  /** 已经绑定的模型 id。 */
  boundIds: string[];
  onClose(): void;
  /** 确认添加：只传要新增的模型 id。 */
  onConfirm(modelIds: string[]): void;
}

/**
 * 从供应商拉回来的模型清单。
 *
 * 用户在这里挑要接入的模型：目录里有的直接按目录能力绑定，
 * 目录外的按模型 id 猜能力与协议，猜不出来的不让进来——
 * 绑错协议比不绑更糟，一调用就失败。
 */
export function ProviderModelPicker({ open, models, boundIds, onClose, onConfirm }: ProviderModelPickerProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);

  const bound = useMemo(() => new Set(boundIds), [boundIds]);
  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return models;
    return models.filter((model) =>
      model.id.toLowerCase().includes(keyword)
      || (model.displayName ?? '').toLowerCase().includes(keyword));
  }, [models, query]);

  function toggle(modelId: string) {
    setSelected((items) => (items.includes(modelId)
      ? items.filter((id) => id !== modelId)
      : [...items, modelId]));
  }

  function selectAll() {
    setSelected(filtered.map((model) => model.id));
  }

  function clear() {
    setSelected([]);
  }

  function confirm() {
    const added = selected.filter((id) => !bound.has(id));
    onConfirm(added);
    setSelected([]);
    setQuery('');
  }

  return (
    <Dialog open={open} onClose={onClose} label="选择模型" className="provider-model-picker">
      <header className="settings-head">
        <h2>选择模型</h2>
        <button type="button" className="studio-icon-button" title="关闭" onClick={onClose}>
          <X size={15} />
        </button>
      </header>
      <div className="provider-model-picker-bar">
        <input
          className="provider-model-picker-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索模型"
          aria-label="搜索模型"
        />
        <button type="button" className="inspector-link" onClick={selectAll}>全选</button>
        <button type="button" className="inspector-link" onClick={clear}>清空</button>
      </div>
      <div className="provider-model-picker-list">
        {filtered.map((model) => (
          <label key={model.id} className="provider-model-picker-item">
            <input
              type="checkbox"
              checked={selected.includes(model.id)}
              onChange={() => toggle(model.id)}
            />
            <span className="provider-model-picker-id">{model.id}</span>
            {model.displayName && <span className="inspector-note">{model.displayName}</span>}
            {bound.has(model.id) && <span className="studio-badge"><Check size={11} /> 已绑定</span>}
          </label>
        ))}
        {!filtered.length && <p className="inspector-note">没有匹配的模型。</p>}
      </div>
      <footer className="run-queue-foot">
        <button type="button" className="studio-button" onClick={confirm} disabled={!selected.length}>
          添加 {selected.length} 个
        </button>
        <button type="button" className="studio-button secondary" onClick={onClose}>取消</button>
      </footer>
    </Dialog>
  );
}
