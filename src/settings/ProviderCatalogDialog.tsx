import { useMemo, useState } from 'react';
import { Check, Plus, Search, Server } from 'lucide-react';
import { providerTemplates } from '../domain/providers/providerCatalog';
import type { CustomProviderInput } from '../domain/providers/providerCatalog';
import {
  PROVIDER_CATEGORY_LABELS,
  PROVIDER_CATEGORY_ORDER,
} from '../domain/providers/providerTemplates';
import type { ProviderTemplate } from '../domain/providers/providerTemplates';
import { useProviderStore } from '../stores/providerStore';
import { Dialog } from '../ui/Dialog';

interface ProviderCatalogDialogProps {
  open: boolean;
  onClose(): void;
  /** 选中的供应商目录 id。 */
  onPick(templateId: string): void;
  /** 新增一家自定义供应商（自建网关 / 中转站 / 本地推理服务）。 */
  onPickCustom(input: CustomProviderInput): void;
}

/**
 * 供应商目录。
 *
 * 和 OpenCode 的 `auth login` 一个思路：先从内置目录里挑一家供应商，
 * 再填 API Key——接入即用，它的模型立刻进入可选列表。
 *
 * 目录按「官方直连 / 订阅套餐 / 聚合中转」分组：订阅套餐（Token Plan、
 * Coding Plan 这类）往往与按量共用同一个地址但计费不同，分组标出来
 * 用户才敢直接接。
 */
export function ProviderCatalogDialog({ open, onClose, onPick, onPickCustom }: ProviderCatalogDialogProps) {
  const profiles = useProviderStore((state) => state.profiles);
  const templates = useMemo(() => providerTemplates(), []);
  const [custom, setCustom] = useState(false);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [authType, setAuthType] = useState<'bearer' | 'header'>('bearer');
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const matched = keyword
      ? templates.filter((template) =>
        template.name.toLowerCase().includes(keyword)
        || template.baseUrl.toLowerCase().includes(keyword)
        || (template.note ?? '').toLowerCase().includes(keyword))
      : templates;
    return PROVIDER_CATEGORY_ORDER
      .map((category) => ({
        category,
        items: matched.filter((template) => template.category === category),
      }))
      .filter((group) => group.items.length > 0);
  }, [templates, query]);

  function close() {
    setCustom(false);
    setName('');
    setBaseUrl('');
    setAuthType('bearer');
    setQuery('');
    onClose();
  }

  function submitCustom() {
    if (!name.trim() || !baseUrl.trim()) return;
    onPickCustom({ name: name.trim(), baseUrl: baseUrl.trim(), authType });
    close();
  }

  function isAdded(template: ProviderTemplate): boolean {
    return profiles.some((profile) => profile.id === template.id
      || (profile.name === template.name && profile.baseUrl === template.baseUrl));
  }

  function renderItem(template: ProviderTemplate) {
    const added = isAdded(template);
    return (
      <button
        key={template.id}
        type="button"
        className="provider-catalog-item"
        disabled={added}
        onClick={() => { onPick(template.id); close(); }}
      >
        <div className="provider-catalog-main">
          <b>{template.name}</b>
          <span className="inspector-note">{template.baseUrl}</span>
          <span className="inspector-note">
            {template.models.length} 个模型
            {template.note ? ` · ${template.note}` : ''}
          </span>
        </div>
        {added
          ? <span className="studio-badge"><Check size={11} /> 已添加</span>
          : <span className="studio-icon-button"><Plus size={14} /></span>}
      </button>
    );
  }

  return (
    <Dialog open={open} onClose={close} label="添加供应商" className="provider-catalog-dialog">
      <header className="settings-head">
        <h2>添加供应商</h2>
      </header>
      {custom ? (
        <div className="provider-catalog-form">
          <p className="inspector-note">
            自建网关、中转站、本地推理服务都可以接。Base URL 填到接口根路径，模型在创建后再往里加。
          </p>
          <label className="studio-field">
            <span>名称</span>
            <input
              value={name}
              autoFocus
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：我的推理网关"
            />
          </label>
          <label className="studio-field">
            <span>Base URL</span>
            <input
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.example.com/v1"
            />
          </label>
          <label className="studio-field">
            <span>鉴权方式</span>
            <select value={authType} onChange={(event) => setAuthType(event.target.value as 'bearer' | 'header')}>
              <option value="bearer">Bearer（Authorization: Bearer …）</option>
              <option value="header">Header（x-api-key）</option>
            </select>
          </label>
          <footer className="run-queue-foot">
            <button
              type="button"
              className="studio-button"
              onClick={submitCustom}
              disabled={!name.trim() || !baseUrl.trim()}
            >
              创建
            </button>
            <button type="button" className="studio-button secondary" onClick={() => setCustom(false)}>
              返回目录
            </button>
          </footer>
        </div>
      ) : (
        <>
          <div className="provider-catalog-search">
            <Search size={13} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索供应商"
              aria-label="搜索供应商"
            />
          </div>
          <div className="provider-catalog-list">
            {groups.map((group) => (
              <section key={group.category} className="provider-catalog-group">
                <h4>{PROVIDER_CATEGORY_LABELS[group.category]}</h4>
                {group.items.map(renderItem)}
              </section>
            ))}
            {!groups.length && <p className="inspector-note">没有匹配的供应商。</p>}
            <button
              type="button"
              className="provider-catalog-item"
              onClick={() => setCustom(true)}
            >
              <div className="provider-catalog-main">
                <b>自定义供应商</b>
                <span className="inspector-note">自建网关 / 中转站 / 本地推理服务，自己填 Base URL</span>
              </div>
              <span className="studio-icon-button"><Server size={14} /></span>
            </button>
          </div>
          <footer className="run-queue-foot">
            <button type="button" className="studio-button secondary" onClick={close}>取消</button>
          </footer>
        </>
      )}
    </Dialog>
  );
}
