import { useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { CATALOG, capabilityProtocols, catalogModel, protocolLabel } from '../domain/providers/catalog';
import {
  CUSTOM_CAPABILITIES,
  customCapabilityOption,
  customModelBinding,
  guessModelBinding,
  guessProtocolFor,
  protocolOptionsFor,
} from '../domain/providers/customModels';
import { isCustomProvider, isProviderConnected, templateForProfile } from '../domain/providers/providerCatalog';
import type { CatalogModel, ModelConfig, ProtocolId, ProviderProfile } from '../domain/types';
import { normalizedKeys, useProviderStore } from '../stores/providerStore';
import { confirmAction } from '../ui/confirmStore';
import { keyStatusLabel } from '../domain/production/labels';
import { ActionSelect } from '../ui/ActionSelect';
import { ProviderModelPicker } from './ProviderModelPicker';
import type { ProviderModelEntry } from '../services/tauri';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const CAPABILITY_LABEL: Record<string, string> = {
  'text.chat': '文本',
  'image.generate': '生图',
  'image.edit': '图片编辑',
  'video.generate': '视频',
  'video.dub': '翻配',
  'audio.tts': '语音',
};

/** 一组能力共有的协议：像生图和图片编辑共用同一套接口时才有交集。 */
function sharedProtocols(capabilities: string[]): ProtocolId[] {
  const lists = capabilities
    .map((capability) => customCapabilityOption(capability)?.protocols ?? [])
    .filter((list) => list.length > 0);
  if (!lists.length) return [];
  return lists.reduce((acc, list) => acc.filter((protocol) => list.includes(protocol)));
}

export function ProviderForm({ profile }: { profile: ProviderProfile }) {
  const saveProfile = useProviderStore((state) => state.saveProfile);
  const saveKeyById = useProviderStore((state) => state.saveKeyById);
  const deleteKey = useProviderStore((state) => state.deleteKey);
  const removeProvider = useProviderStore((state) => state.removeProvider);
  const addKey = useProviderStore((state) => state.addKey);
  const upsertBinding = useProviderStore((state) => state.upsertBinding);
  const removeBinding = useProviderStore((state) => state.removeBinding);
  const test = useProviderStore((state) => state.test);
  const fetchModels = useProviderStore((state) => state.fetchModels);

  const [name, setName] = useState(profile.name);
  const [baseUrl, setBaseUrl] = useState(profile.baseUrl);
  const [enabled, setEnabled] = useState(profile.enabled);
  const [keys, setKeys] = useState(() => normalizedKeys(profile));
  const [models, setModels] = useState<ModelConfig[]>(profile.models);
  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [customModelId, setCustomModelId] = useState('');
  const [customCapabilities, setCustomCapabilities] = useState<string[]>([CUSTOM_CAPABILITIES[0].capability]);
  const [customProtocol, setCustomProtocol] = useState<ProtocolId>(CUSTOM_CAPABILITIES[0].protocols[0]);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [fetched, setFetched] = useState<ProviderModelEntry[]>([]);
  const [status, setStatus] = useState<{ ok: boolean; message: string }>();

  useEffect(() => {
    setName(profile.name);
    setBaseUrl(profile.baseUrl);
    setEnabled(profile.enabled);
    setKeys(normalizedKeys(profile));
    setModels(profile.models);
    setKeyInputs({});
  }, [profile]);

  const selectedIds = useMemo(() => new Set(models.map((model) => model.id)), [models]);
  const connected = isProviderConnected(profile);
  const template = useMemo(() => templateForProfile(profile), [profile]);
  const custom = useMemo(() => isCustomProvider(profile), [profile]);

  /** 自定义模型可选的协议：取所选能力协议列表的交集；没有交集就退到各能力的默认协议。 */
  const customProtocols = useMemo(() => sharedProtocols(customCapabilities), [customCapabilities]);

  /**
   * 这家能提供的模型：目录里给它的那些，加上用户自己加的。
   *
   * 不再列全部内置模型：接入一家供应商不等于提供 25 个模型，
   * 逐个勾全量目录既没意义也容易配错。
   */
  const offeredModels = useMemo<CatalogModel[]>(() => {
    const list: CatalogModel[] = [];
    const seen = new Set<string>();
    for (const item of template?.models ?? []) {
      const catalog = catalogModel(item.id);
      if (!catalog || seen.has(catalog.id)) continue;
      seen.add(catalog.id);
      list.push(catalog);
    }
    for (const model of models) {
      if (seen.has(model.id)) continue;
      seen.add(model.id);
      const catalog = catalogModel(model.id);
      list.push(catalog ?? {
        id: model.id,
        displayName: model.displayName || model.id,
        vendor: model.vendor ?? '自定义',
        capabilities: model.capabilities,
      });
    }
    return list;
  }, [template, models]);

  const addableModels = useMemo(() => CATALOG.filter((catalog) => !selectedIds.has(catalog.id)), [selectedIds]);

  /**
   * 这家能提供、但还没接进来的模型。
   *
   * 「接入即绑定」是产品的基本原则：连上供应商，它的模型就该可用。
   * 但配置可能是用户自己建的（自建网关填了同样的地址），也可能是
   * 目录更新之前建的——这些情况下目录模型不会自动挂上，用户看到的就是
   * 「目录里明明有这个模型，列表里却没有」。这里给一个显式的一键补齐入口。
   */
  const unboundOffered = useMemo(
    () => offeredModels.filter((item) => !selectedIds.has(item.id)),
    [offeredModels, selectedIds],
  );

  function currentProfile(next: Partial<ProviderProfile> = {}): ProviderProfile {
    return {
      ...profile,
      name: name.trim() || profile.name,
      baseUrl: baseUrl.trim(),
      enabled,
      schemaVersion: 2,
      keys: keys.map((key) => ({ ...key, hasSecret: undefined })),
      models,
      ...next,
    };
  }

  function toggleModel(modelId: string) {
    if (selectedIds.has(modelId)) {
      setModels((items) => items.filter((model) => model.id !== modelId));
      return;
    }
    const next = upsertBinding(currentProfile(), modelId, {});
    setModels(next.models);
  }

  function patchModel(modelId: string, patch: Partial<ModelConfig>) {
    const next = upsertBinding(currentProfile(), modelId, patch);
    setModels(next.models);
  }

  /**
   * 加一个目录里没有的模型。
   *
   * 自定义供应商的模型往往不在内置目录中（自建微调模型、代理网关的别名），
   * 用户自己给模型 id、说清干什么活、用什么协议就够了。
   */
  function addCustomModel() {
    const modelId = customModelId.trim();
    if (!modelId) return;
    if (!customCapabilities.length) {
      setStatus({ ok: false, message: '至少勾选一个能力' });
      return;
    }
    if (selectedIds.has(modelId)) {
      setStatus({ ok: false, message: `「${modelId}」已经在列表里了` });
      return;
    }
    const binding = customModelBinding(modelId, customCapabilities, customProtocol);
    const next = upsertBinding(currentProfile(), modelId, binding);
    setModels(next.models);
    setCustomModelId('');
    setStatus({ ok: true, message: `已添加模型 ${modelId}` });
  }

  function patchProtocol(modelId: string, capability: string, protocol: string) {
    const binding = models.find((model) => model.id === modelId);
    const protocols = { ...(binding?.protocols ?? {}), [capability]: protocol as ProtocolId };
    patchModel(modelId, { protocols });
  }

  /**
   * 勾选/取消一个已有绑定的能力（仅目录外的自定义模型）。
   *
   * 之前能力只在添加时声明一次，之后改不了：模型实际支持生图+编辑
   * 而添加时只勾了一个，就永远补不上另一半。保留能力沿用已选协议，
   * 新勾的能力沿用绑定里已用的协议（若适用），否则退到该能力的默认。
   */
  function toggleBindingCapability(modelId: string, capability: string) {
    const binding = models.find((model) => model.id === modelId);
    if (!binding) return;
    const has = binding.capabilities.some((item) => item.capability === capability);
    const nextIds = has
      ? binding.capabilities.map((item) => item.capability).filter((id) => id !== capability)
      : [...binding.capabilities.map((item) => item.capability), capability];
    if (!nextIds.length) {
      setStatus({ ok: false, message: '至少保留一个能力' });
      return;
    }
    const protocols: Record<string, ProtocolId> = {};
    const declared = nextIds.map((id) => {
      const option = customCapabilityOption(id);
      const retained = binding.capabilities.find((item) => item.capability === id);
      const protocol = binding.protocols?.[id]
        ?? (Object.values(binding.protocols ?? {}) as ProtocolId[])
          .find((item) => option?.protocols.includes(item))
        ?? option?.protocols[0];
      if (protocol) protocols[id] = protocol;
      return retained ?? {
        capability: id,
        inputTransport: option?.inputTransport ?? ['dataUrl'],
        async: option?.async ?? false,
        protocols: protocol ? [protocol] : [],
      };
    });
    patchModel(modelId, { capabilities: declared, protocols });
  }

  /** 勾选/取消自定义模型的一个能力；协议没有交集时退到新交集的第一个。 */
  function toggleCustomCapability(capability: string) {
    const next = customCapabilities.includes(capability)
      ? customCapabilities.filter((item) => item !== capability)
      : [...customCapabilities, capability];
    setCustomCapabilities(next);
    const shared = sharedProtocols(next);
    if (shared.length && !shared.includes(customProtocol)) setCustomProtocol(shared[0]);
  }

  function patchKeyLabel(keyId: string, label: string) {
    setKeys((items) => items.map((key) => (key.id === keyId ? { ...key, label } : key)));
  }

  async function save(): Promise<boolean> {
    setBusy(true);
    setStatus(undefined);
    try {
      // 填了新密钥的 Key：把引用切到新约定（provider/{id}/key/{keyId}），
      // 旧版单 Key 的账户名（provider/{id}）就此退役。
      const filled = keys.filter((key) => keyInputs[key.id]?.trim());
      const nextKeys = keys.map((key) => (filled.some((item) => item.id === key.id)
        ? { ...key, keyRef: `provider/${profile.id}/key/${key.id}`, hasSecret: true }
        : key));
      // 先落密钥、成功后再写配置：任一密钥保存失败都不写 hasSecret/不切 keyRef，
      // 否则会出现 UI 显示已连接但后端没有密钥。
      for (const key of filled) {
        await saveKeyById(profile.id, key.id, keyInputs[key.id].trim());
      }
      await saveProfile({ ...currentProfile(), keys: nextKeys });
      setKeys(nextKeys);
      setKeyInputs({});
      setStatus({ ok: true, message: '已保存' });
      return true;
    } catch (error) {
      setStatus({ ok: false, message: messageOf(error) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  /**
   * 测试连接。
   *
   * 后端只能测「已保存的配置」，所以这里先把当前草稿落库再测：
   * 否则用户改了 Base URL 或换了 Key 却没点保存时，测的是旧配置，
   * 会得到「我明明改对了怎么还连不上」的误判。
   */
  async function runTest() {
    setTesting(true);
    setStatus(undefined);
    try {
      const saved = await save();
      if (!saved) return;
      const result = await test(profile.id);
      setStatus({ ok: result.ok, message: result.message });
    } catch (error) {
      setStatus({ ok: false, message: messageOf(error) });
    } finally {
      setTesting(false);
    }
  }

  /**
   * 拉取供应商的模型列表。
   *
   * 和测试连接一样先落库再请求：后端只能读已保存的配置，
   * 用户刚填的 Key 没保存的话，拉回来的是旧 Key 下的列表。
   */
  async function runFetchModels() {
    setFetching(true);
    setStatus(undefined);
    try {
      const saved = await save();
      if (!saved) return;
      const result = await fetchModels(profile.id);
      if (!result.models.length) {
        setStatus({ ok: false, message: '这家供应商没有返回模型列表' });
        return;
      }
      setFetched(result.models);
      setPickerOpen(true);
    } catch (error) {
      setStatus({ ok: false, message: messageOf(error) });
    } finally {
      setFetching(false);
    }
  }

  /**
   * 把一批模型绑到这家供应商上。
   *
   * 目录里的模型用目录声明的能力，协议按这家供应商的接口家族选
   * （同一家 OpenRouter 上的 Claude 走的是 OpenAI 兼容协议，不是 Anthropic）。
   * 目录外的模型按 id 猜能力与协议，猜不出来就跳过——绑错协议一调用就失败。
   */
  function bindModelIds(modelIds: string[]) {
    const family = template?.family ?? 'openai';
    let next = models;
    const skipped: string[] = [];
    for (const modelId of modelIds) {
      const catalog = catalogModel(modelId);
      let binding: ModelConfig | undefined;
      if (catalog) {
        const protocols: Record<string, ProtocolId> = {};
        for (const capability of catalog.capabilities) {
          const protocol = guessProtocolFor(capability.capability, family)
            ?? capabilityProtocols(catalog.id, capability.capability)[0];
          if (protocol) protocols[capability.capability] = protocol;
        }
        binding = {
          id: catalog.id,
          displayName: catalog.displayName,
          vendor: catalog.vendor,
          capabilities: catalog.capabilities,
          defaults: catalog.defaults,
          params: catalog.params,
          protocols,
          priority: 100,
          enabled: true,
        };
      } else {
        const entry = fetched.find((item) => item.id === modelId);
        binding = guessModelBinding(modelId, family, entry?.displayName);
        if (!binding) {
          skipped.push(modelId);
          continue;
        }
      }
      next = upsertBinding({ ...profile, models: next }, modelId, binding).models;
    }
    setModels(next);
    const added = modelIds.length - skipped.length;
    setStatus({
      ok: true,
      message: skipped.length
        ? `已添加 ${added} 个模型；${skipped.length} 个猜不出能力，已跳过：${skipped.slice(0, 3).join('、')}`
        : `已添加 ${added} 个模型`,
    });
  }

  async function removeKeyRow(keyId: string) {
    const label = keys.find((key) => key.id === keyId)?.label || keyId;
    const confirmed = await confirmAction({
      title: '删除 API Key',
      message: `确定删除「${label}」？`,
      detail: '密钥会从本机数据库中移除，需要重新填写才能使用。此操作不可撤销。',
      tone: 'danger',
      confirmText: '删除 Key',
    });
    if (!confirmed) return;
    try {
      await deleteKey(profile.id, keyId);
      setKeys((items) => items.filter((key) => key.id !== keyId));
    } catch (error) {
      setStatus({ ok: false, message: messageOf(error) });
    }
  }

  async function removeProviderRow() {
    const confirmed = await confirmAction({
      title: '删除供应商',
      message: `确定删除「${profile.name}」？`,
      detail: '这家供应商的配置和数据库里的 API Key 都会一并删除，需要重新接入才能使用。',
      tone: 'danger',
      confirmText: '删除供应商',
    });
    if (!confirmed) return;
    try {
      await removeProvider(profile.id);
    } catch (error) {
      setStatus({ ok: false, message: messageOf(error) });
    }
  }

  return (
    <section className="settings-provider">
      <header className="settings-provider-head">
        <div>
          <b>{profile.name}</b>
          <span className="studio-badge">{profile.id}</span>
          {custom && <span className="studio-badge">自定义</span>}
          <span className={`studio-badge ${connected ? 'mint' : 'warn'}`}>
            {connected ? '已连接' : '未连接'}
          </span>
        </div>
        <div className="settings-provider-tools">
          <label className="settings-check">
            <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> 启用
          </label>
          <button
            type="button"
            className="settings-remove"
            title="删除供应商"
            aria-label={`删除供应商 ${profile.name}`}
            onClick={() => { void removeProviderRow(); }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </header>

      {!connected && (
        <p className="inspector-warning">
          还没有 API Key：填入并保存后，这家供应商才会被调用，它的模型也会出现在模型列表里。
        </p>
      )}

      <label className="studio-field">
        <span>名称</span>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：火山方舟" />
      </label>

      <label className="studio-field">
        <span>Base URL</span>
        <input
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          placeholder="https://api.example.com/v1"
        />
      </label>

      <div className="settings-models">
        <div className="settings-models-head">
          <h4>API Key</h4>
          <button
            type="button"
            className="inspector-link"
            onClick={() => setKeys((items) => [...items, {
              id: `key_${items.length + 1}_${Math.random().toString(36).slice(2, 7)}`,
              label: `Key ${items.length + 1}`,
              keyRef: `provider/${profile.id}/key/key_${items.length + 1}`,
              enabled: true,
              status: 'active',
              hasSecret: false,
            }])}
          >
            <Plus size={11} /> 添加 Key
          </button>
        </div>
        {keys.map((key) => (
          <div className="settings-key" key={key.id}>
            <input
              className="settings-key-label"
              value={key.label}
              onChange={(event) => patchKeyLabel(key.id, event.target.value)}
              placeholder="Key 名称"
            />
            <span className={`studio-badge ${key.status === 'invalid' ? 'warn' : ''}`}>
              {keyStatusLabel(key.status, Boolean(key.hasSecret))}
            </span>
            <input
              type="password"
              autoComplete="off"
              value={keyInputs[key.id] ?? ''}
              onChange={(event) => setKeyInputs((items) => ({ ...items, [key.id]: event.target.value }))}
              placeholder={key.hasSecret ? '••••••••（留空不修改）' : '粘贴 API Key'}
            />
            <button
              type="button"
              className="settings-remove"
              title="删除 Key"
              onClick={() => { void removeKeyRow(key.id); }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
        <p className="inspector-note">多个 Key 按顺序尝试：某个 Key 鉴权失败或限流时自动换下一个。</p>
      </div>

      <div className="settings-models">
        <div className="settings-models-head">
          <h4>提供的模型</h4>
          <div className="settings-models-tools">
            <button
              type="button"
              className="inspector-link"
              onClick={() => { void runFetchModels(); }}
              disabled={fetching}
              title="从供应商拉取它提供的模型清单"
            >
              <RefreshCw size={11} /> {fetching ? '获取中…' : '获取模型列表'}
            </button>
            <ActionSelect
              label="添加其它模型"
              placeholder="添加其它模型"
              options={addableModels.map((catalog) => ({ value: catalog.id, label: catalog.displayName }))}
              onPick={(modelId) => toggleModel(modelId)}
            />
          </div>
        </div>
        {(unboundOffered.length > 0 || !template) && (
          <div className="settings-models-hint">
            <span className="inspector-note">
              {unboundOffered.length > 0
                ? `内置目录「${template?.name ?? ''}」还有 ${unboundOffered.length} 个模型没接入，接入后才会出现在模型列表里。`
                : '这家是自定义供应商：模型需要自己加，也可以点「获取模型列表」从服务端拉一份。'}
            </span>
            {unboundOffered.length > 0 && (
              <button
                type="button"
                className="inspector-link"
                onClick={() => bindModelIds(unboundOffered.map((item) => item.id))}
              >
                接入这 {unboundOffered.length} 个模型
              </button>
            )}
          </div>
        )}
        <div className="settings-capabilities" role="group" aria-label="自定义模型能力">
          {CUSTOM_CAPABILITIES.map((option) => (
            <label key={option.capability}>
              <input
                type="checkbox"
                checked={customCapabilities.includes(option.capability)}
                onChange={() => toggleCustomCapability(option.capability)}
              />
              {option.label}
            </label>
          ))}
        </div>
        <div className="settings-custom-model">
          <input
            value={customModelId}
            onChange={(event) => setCustomModelId(event.target.value)}
            placeholder="模型 ID，例如 gpt-4o-mini"
            aria-label="自定义模型 ID"
          />
          {customProtocols.length > 0 && (
            <select
              value={customProtocol}
              aria-label="自定义模型协议"
              onChange={(event) => setCustomProtocol(event.target.value as ProtocolId)}
            >
              {customProtocols.map((protocol) => (
                <option key={protocol} value={protocol}>{protocolLabel(protocol)}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="studio-button secondary"
            onClick={addCustomModel}
            disabled={!customModelId.trim()}
          >
            添加
          </button>
        </div>
        <div className="settings-capabilities">
          {offeredModels.map((catalog) => (
            <label key={catalog.id}>
              <input
                type="checkbox"
                checked={selectedIds.has(catalog.id)}
                onChange={() => toggleModel(catalog.id)}
              />
              {catalog.displayName}
              <span className="inspector-note"> · {catalog.vendor}</span>
            </label>
          ))}
          {!offeredModels.length && (
            <p className="inspector-note">这家还没有绑定模型，从右上角挑一个加进来。</p>
          )}
        </div>
        {models.map((model) => {
          const catalog = CATALOG.find((item) => item.id === model.id);
          return (
            <div className="settings-model" key={model.id}>
              <div className="settings-model-row">
                <b>{model.displayName || model.id}</b>
                <button
                  type="button"
                  className="settings-remove"
                  title="移除该模型"
                  onClick={() => setModels((items) => items.filter((item) => item.id !== model.id))}
                >
                  <Trash2 size={12} />
                </button>
              </div>
              {!catalog && (
                <div className="settings-capabilities" role="group" aria-label="模型能力">
                  {CUSTOM_CAPABILITIES.map((option) => (
                    <label key={option.capability}>
                      <input
                        type="checkbox"
                        checked={model.capabilities.some((item) => item.capability === option.capability)}
                        onChange={() => toggleBindingCapability(model.id, option.capability)}
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              )}
              <div className="settings-capabilities">
                {(catalog?.capabilities ?? model.capabilities).map((capability) => {
                  const options = protocolOptionsFor(model, capability.capability);
                  const current = model.protocols?.[capability.capability]
                    ?? options[0]
                    ?? 'openai-chat';
                  return (
                    <label key={capability.capability}>
                      {CAPABILITY_LABEL[capability.capability] ?? capability.capability}
                      <select
                        value={current}
                        onChange={(event) => patchProtocol(model.id, capability.capability, event.target.value)}
                      >
                        {options.map((protocol) => (
                          <option key={protocol} value={protocol}>{protocolLabel(protocol)}</option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="settings-actions">
        <button type="button" className="studio-button" onClick={() => { void save(); }} disabled={busy}>
          {busy ? '保存中…' : '保存'}
        </button>
        <button type="button" className="studio-button secondary" onClick={() => { void runTest(); }} disabled={testing}>
          {testing ? '测试中…' : '测试连接'}
        </button>
      </div>
      {status && <p className={status.ok ? 'settings-ok' : 'settings-error'}>{status.message}</p>}
      <ProviderModelPicker
        open={pickerOpen}
        models={fetched}
        boundIds={models.map((model) => model.id)}
        onClose={() => setPickerOpen(false)}
        onConfirm={(modelIds) => {
          bindModelIds(modelIds);
          setPickerOpen(false);
        }}
      />
    </section>
  );
}
