import { describe, expect, it } from 'vitest';
import type { ProviderProfile } from '../types';
import {
  connectedModelIds,
  isCustomProvider,
  isProviderConnected,
  profileFromCustom,
  profileFromTemplate,
  providerTemplates,
  uniqueProviderId,
} from './providerCatalog';

function profile(patch: Partial<ProviderProfile> = {}): ProviderProfile {
  return {
    id: 'p1', name: '测试供应商', adapter: 'openai-compatible', baseUrl: 'https://example.com',
    auth: { type: 'bearer', keyRef: 'provider/p1' }, models: [], enabled: true, schemaVersion: 2,
    keys: [{ id: 'default', label: '默认 Key', keyRef: 'provider/p1/key/default', enabled: true, status: 'active', hasSecret: false }],
    ...patch,
  };
}

describe('供应商目录', () => {
  it('从模型目录派生供应商：OpenAI 提供 GPT 与 GPT Image', () => {
    const templates = providerTemplates();
    const openai = templates.find((template) => template.id === 'openai');
    expect(openai).toBeTruthy();
    expect(openai?.baseUrl).toBe('https://api.openai.com');
    expect(openai?.models.map((item) => item.id)).toContain('gpt-6-astra');
    expect(openai?.models.map((item) => item.id)).toContain('gpt-image-2.6-flare');
    // 中文供应商名也要有稳定 id。
    expect(templates.some((template) => template.id === 'volcengine-ark')).toBe(true);
    expect(templates.some((template) => template.id === 'xiaomi-mimo')).toBe(true);
  });

  it('接入即绑定：模型按目录建议挂上协议，并留一条空 Key', () => {
    const template = providerTemplates().find((item) => item.id === 'minimax')!;
    const created = profileFromTemplate(template, []);
    expect(created.id).toBe('minimax');
    expect(created.baseUrl).toBe(template.baseUrl);
    expect(created.keys).toHaveLength(1);
    expect(created.keys?.[0].hasSecret).toBe(false);
    const video = created.models.find((model) => model.id === 'MiniMax-H3');
    expect(video?.protocols?.['video.generate']).toBe('minimax-video');
  });

  it('id 撞车时加后缀，不覆盖已有配置', () => {
    const template = providerTemplates()[0];
    expect(uniqueProviderId(template.id, [])).toBe(template.id);
    expect(uniqueProviderId(template.id, [template.id])).toBe(`${template.id}-2`);
  });

  it('列出 MAGI-2 的两家供应商：官方与中转', () => {
    const templates = providerTemplates();
    const official = templates.find((item) => item.id === 'sand-ai');
    expect(official?.baseUrl).toBe('https://api.sand.ai');
    expect(official?.family).toBe('magi');
    expect(official?.models.map((item) => item.id)).toContain('magi-2');
    expect(official?.models.find((item) => item.id === 'magi-2')?.protocol).toBe('magi-video');

    const relay = templates.find((item) => item.id === 'magi-relay');
    expect(relay?.family).toBe('magi-relay');
    // 中转侧三个模型 id 各对应一种输入模式。
    expect(relay?.models.map((item) => item.id)).toEqual([
      'magi-2-text-to-video',
      'magi-2-image-to-video',
      'magi-2-reference-to-video',
    ]);
  });

  it('接入 MAGI-2 后模型就绑上了对应协议', () => {
    const official = providerTemplates().find((item) => item.id === 'sand-ai')!;
    const created = profileFromTemplate(official, []);
    expect(created.models.find((model) => model.id === 'magi-2')?.protocols?.['video.generate'])
      .toBe('magi-video');

    const relay = providerTemplates().find((item) => item.id === 'magi-relay')!;
    const relayProfile = profileFromTemplate(relay, []);
    const text = relayProfile.models.find((model) => model.id === 'magi-2-text-to-video');
    expect(text?.protocols?.['video.generate']).toBe('magi-relay-video');
  });
});

describe('自定义供应商', () => {
  it('用户自己给名称和 Base URL，模型留空后加', () => {
    const created = profileFromCustom(
      { name: '我的网关', baseUrl: 'https://gw.example.com/v1', authType: 'bearer' },
      [],
    );
    expect(created.name).toBe('我的网关');
    expect(created.baseUrl).toBe('https://gw.example.com/v1');
    expect(created.models).toEqual([]);
    expect(created.keys?.[0].hasSecret).toBe(false);
    expect(created.auth.type).toBe('bearer');
  });

  it('id 撞车时加后缀，不覆盖已有配置', () => {
    const created = profileFromCustom(
      { name: 'My Proxy', baseUrl: 'https://a.example.com', authType: 'header' },
      ['my-proxy'],
    );
    expect(created.id).toBe('my-proxy-2');
    expect(created.auth.type).toBe('header');
  });

  it('中文名用主机名当 id，稳定可复现', () => {
    const created = profileFromCustom(
      { name: '我的推理网关', baseUrl: 'https://gw.example.com/v1', authType: 'bearer' },
      [],
    );
    expect(created.id).toBe('gw-example-com');
  });

  it('能认出目录外的供应商', () => {
    const custom = profileFromCustom({ name: 'My Proxy', baseUrl: 'https://a.example.com', authType: 'bearer' }, []);
    expect(isCustomProvider(custom)).toBe(true);
    const template = providerTemplates()[0];
    expect(isCustomProvider(profileFromTemplate(template, []))).toBe(false);
  });
});

describe('接入状态', () => {
  it('没有可用 Key 就算未接入', () => {
    expect(isProviderConnected(profile())).toBe(false);
    expect(isProviderConnected(profile({
      keys: [{ id: 'default', label: 'k', keyRef: 'r', enabled: true, status: 'invalid', hasSecret: true }],
    }))).toBe(false);
    expect(isProviderConnected(profile({
      keys: [{ id: 'default', label: 'k', keyRef: 'r', enabled: false, status: 'active', hasSecret: true }],
    }))).toBe(false);
    expect(isProviderConnected(profile({
      keys: [{ id: 'default', label: 'k', keyRef: 'r', enabled: true, status: 'active', hasSecret: true }],
    }))).toBe(true);
  });

  it('停用的供应商不算已接入', () => {
    expect(isProviderConnected(profile({
      enabled: false,
      keys: [{ id: 'default', label: 'k', keyRef: 'r', enabled: true, status: 'active', hasSecret: true }],
    }))).toBe(false);
  });

  it('已接入的模型 id 才进集合', () => {
    const connected = profile({
      id: 'a', name: 'A',
      keys: [{ id: 'default', label: 'k', keyRef: 'r', enabled: true, status: 'active', hasSecret: true }],
      models: [{ id: 'm1', displayName: 'M1', capabilities: [] }],
    });
    const pending = profile({ id: 'b', name: 'B', models: [{ id: 'm2', displayName: 'M2', capabilities: [] }] });
    expect([...connectedModelIds([connected, pending])]).toEqual(['m1']);
  });
});

describe('火山方舟接入', () => {
  it('接入即挂上 Seed Audio 翻配模型：协议与公网素材口径都跟着目录走', () => {
    const template = providerTemplates().find((item) => item.id === 'volcengine-ark')!;
    expect(template).toBeTruthy();
    const created = profileFromTemplate(template, []);
    const binding = created.models.find((model) => model.id === 'doubao-seed-audio-1-5-261128');
    expect(binding).toBeTruthy();
    expect(binding?.protocols?.['video.dub']).toBe('ark-audio-dub');
    const capability = binding?.capabilities.find((item) => item.capability === 'video.dub');
    // 上游只收公网地址：本地素材要先传素材桶。
    expect(capability?.inputTransport).toEqual(['publicUrl']);
    // 同步接口：不建异步任务行。
    expect(capability?.async).toBe(false);
  });

  it('接入即挂上 Seedance 各档模型，协议都走 seedance-video', () => {
    const template = providerTemplates().find((item) => item.id === 'volcengine-ark')!;
    const created = profileFromTemplate(template, []);
    for (const id of [
      'doubao-seedance-2-5-260628',
      'doubao-seedance-2-5-flash-261115',
      'doubao-seedance-2-0-260128',
      'doubao-seedance-2-0-fast-260128',
      'doubao-seedance-2-0-mini-260615',
    ]) {
      const binding = created.models.find((model) => model.id === id);
      expect(binding, id).toBeTruthy();
      expect(binding?.protocols?.['video.generate'], id).toBe('seedance-video');
    }
  });
});
