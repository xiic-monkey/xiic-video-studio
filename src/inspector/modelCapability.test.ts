import { describe, expect, it } from 'vitest';
import type { ProviderProfile } from '../domain/types';
import { edge, makeDoc, node } from '../domain/graph/testFixtures';
import { profileFromTemplate, providerTemplates } from '../domain/providers/providerCatalog';
import { capabilityForNode, capabilityLabel, modelChoices, modelOptions } from './model';

const capability = (name: string) => ({ capability: name, inputTransport: ['dataUrl'] as const, async: false });

const profiles: ProviderProfile[] = [
  {
    id: 'oai', name: 'OpenAI 兼容', adapter: 'openai-compatible', baseUrl: 'https://example.com',
    auth: { type: 'bearer', keyRef: 'provider/oai' }, enabled: true, schemaVersion: 2,
    keys: [{ id: 'default', label: '默认 Key', keyRef: 'provider/oai/key/default', enabled: true, status: 'active', hasSecret: true }],
    models: [{ id: 'gpt', displayName: 'GPT', capabilities: [{ ...capability('text.chat'), inputTransport: ['dataUrl'] }] }],
  },
  {
    id: 'nokey', name: '还没配 Key', adapter: 'openai-compatible', baseUrl: '',
    auth: { type: 'bearer', keyRef: 'provider/nokey' }, enabled: true, schemaVersion: 2,
    keys: [{ id: 'default', label: '默认 Key', keyRef: 'provider/nokey/key/default', enabled: true, status: 'active', hasSecret: false }],
    models: [{ id: 'y', displayName: 'Y', capabilities: [{ ...capability('text.chat'), inputTransport: ['dataUrl'] }] }],
  },
  {
    id: 'off', name: '停用', adapter: 'openai-compatible', baseUrl: '',
    auth: { type: 'bearer', keyRef: 'provider/off' }, enabled: false, schemaVersion: 2,
    keys: [{ id: 'default', label: '默认 Key', keyRef: 'provider/off/key/default', enabled: true, status: 'active', hasSecret: true }],
    models: [{ id: 'x', displayName: 'X', capabilities: [{ ...capability('text.chat'), inputTransport: ['dataUrl'] }] }],
  },
];

describe('model capability routing', () => {
  it('只列出已接入供应商的模型', () => {
    // 停了用的（off）和没配 Key 的（nokey）都不该出现：
    // 模型列表里摆一个跑不起来的选项，只会把问题拖到运行那一刻。
    expect(modelOptions(profiles, 'text.chat')).toEqual([
      { providerId: 'oai', providerName: 'OpenAI 兼容', modelId: 'gpt', modelName: 'GPT' },
    ]);
    expect(modelOptions(profiles, 'video.generate')).toEqual([]);
  });

  it('maps node types and reference ports to capabilities', () => {
    const doc = makeDoc(
      [node('t', 'text'), node('i', 'image'), node('v', 'video'), node('a', 'audio'), node('e', 'image')],
      [
        edge('e1', 't', 'e'),
        edge('e2', 'i', 'e', 'image', 'references', 'reference_image'),
      ],
    );
    expect(capabilityForNode(doc, doc.nodes.t)).toBe('text.chat');
    expect(capabilityForNode(doc, doc.nodes.i)).toBe('image.generate');
    expect(capabilityForNode(doc, doc.nodes.v)).toBe('video.generate');
    expect(capabilityForNode(doc, doc.nodes.a)).toBe('audio.tts');
    expect(capabilityForNode(doc, doc.nodes.e)).toBe('image.edit');
  });

  it('labels capabilities in Chinese', () => {
    expect(capabilityLabel('video.generate')).toBe('视频生成');
    expect(capabilityLabel('unknown.cap')).toBe('unknown.cap');
  });

  it('目录外的模型（自己加的、拉回来的）同样进模型列表', () => {
    // 用户接了 MiniMax、拉回 MiniMax-M3.1-Flash 这种目录里没有的模型：
    // 它不在 CATALOG 里，但绑定声明了能力，就该出现在文本模型的列表中。
    const custom: ProviderProfile[] = [{
      id: 'minimax-cn', name: 'MiniMax CN', adapter: 'openai-compatible', baseUrl: 'https://api.minimaxi.com',
      auth: { type: 'bearer', keyRef: 'provider/minimax-cn' }, enabled: true, schemaVersion: 2,
      keys: [{ id: 'default', label: '默认 Key', keyRef: 'provider/minimax-cn/key/default', enabled: true, status: 'active', hasSecret: true }],
      models: [{
        id: 'MiniMax-M3.1-Flash',
        displayName: 'MiniMax-M3.1-Flash',
        capabilities: [{ capability: 'text.chat', inputTransport: ['dataUrl'], async: false, protocols: ['openai-chat'] }],
        protocols: { 'text.chat': 'openai-chat' },
      }],
    }];
    expect(modelOptions(custom, 'text.chat')).toEqual([
      { providerId: 'minimax-cn', providerName: 'MiniMax CN', modelId: 'MiniMax-M3.1-Flash', modelName: 'MiniMax-M3.1-Flash' },
    ]);
    // 能力不匹配的模型不出现：它只是文本模型，不能出现在生图列表里。
    expect(modelOptions(custom, 'image.generate')).toEqual([]);
  });

  it('接了火山方舟，Seedance 各档都进视频节点的模型列表', () => {
    const template = providerTemplates().find((item) => item.id === 'volcengine-ark')!;
    const profile = profileFromTemplate(template, []);
    // 配上 Key 才算已接入：没 Key 的供应商不参与模型列表。
    profile.keys = profile.keys?.map((key) => ({ ...key, hasSecret: true }));
    const ids = modelChoices([profile], 'video.generate').map((choice) => choice.modelId);
    expect(ids).toContain('doubao-seedance-2-5-260628');
    expect(ids).toContain('doubao-seedance-2-5-flash-261115');
    expect(ids).toContain('doubao-seedance-2-0-260128');
    expect(ids).toContain('doubao-seedance-2-0-fast-260128');
    expect(ids).toContain('doubao-seedance-2-0-mini-260615');
  });
});
