import { describe, expect, it } from 'vitest';
import { syncCatalogCapabilities } from './providerStore';
import type { ModelCapability, ProviderProfile } from '../domain/types';

function profile(capabilities: ModelCapability[]): ProviderProfile {
  return {
    id: 'openai-compatible',
    name: 'OpenAI 兼容中转',
    adapter: 'openai-compatible',
    baseUrl: 'https://relay.example/v1',
    auth: { type: 'bearer', keyRef: 'provider/openai-compatible' },
    enabled: true,
    schemaVersion: 2,
    models: [{
      id: 'gpt-image-2.6-flare',
      displayName: 'GPT Image 2.6 Flare',
      capabilities,
    }],
  };
}

describe('syncCatalogCapabilities', () => {
  it('补齐目录新增的能力，不动已有的覆盖值', () => {
    const { profile: synced, changed } = syncCatalogCapabilities(profile([
      { capability: 'image.generate', inputTransport: ['dataUrl'], async: false },
    ]));
    expect(changed).toBe(true);
    const capabilities = synced.models[0].capabilities;
    expect(capabilities.map((item) => item.capability)).toContain('image.generate');
    // 目录里的 image.edit 被补上了。
    expect(capabilities.map((item) => item.capability)).toContain('image.edit');
  });

  /**
   * 用户已有的覆盖值必须原样保留。
   *
   * 只断言能力名存在是不够的：把用户配置整个换成目录值，能力名一样在，
   * 测试照样通过 —— 而用户的自定义传输方式、价格等就被人悄悄覆盖了。
   */
  it('保留用户自己配的能力覆盖值', () => {
    const overridden: ModelCapability = {
      capability: 'image.generate',
      inputTransport: ['multipart'],
      async: false,
      maxReferenceImages: 7,
    };
    const { profile: synced } = syncCatalogCapabilities(profile([overridden]));

    const kept = synced.models[0].capabilities.find((item) => item.capability === 'image.generate');
    expect(kept).toEqual(overridden);
    // 目录给的是别的传输方式，也没资格覆盖用户的。
    expect(kept!.inputTransport).toEqual(['multipart']);
    expect(kept!.maxReferenceImages).toBe(7);
  });

  /**
   * 补进来的能力要带目录里的完整字段。
   *
   * 后端按这些字段决定能不能收参考图、补图上限是多少，
   * 只补一个空壳能力项的话，前端看着有、后端照样跳过这家供应商。
   */
  it('补进来的能力带上目录声明的完整字段', () => {
    const { profile: synced } = syncCatalogCapabilities(profile([
      { capability: 'image.generate', inputTransport: ['dataUrl'], async: false },
    ]));

    const added = synced.models[0].capabilities.find((item) => item.capability === 'image.edit');
    expect(added).toBeDefined();
    expect(added!.inputTransport.length).toBeGreaterThan(0);
    expect(added!.async).toBeDefined();
  });

  it('能力齐全时不动配置', () => {
    const input = profile([
      { capability: 'image.generate', inputTransport: ['dataUrl'], async: false },
      { capability: 'image.edit', inputTransport: ['dataUrl'], async: false },
    ]);
    const { profile: synced, changed } = syncCatalogCapabilities(input);
    expect(changed).toBe(false);
    expect(synced).toBe(input);
  });

  it('目录里没有的模型不处理', () => {
    const input = profile([{ capability: 'image.generate', inputTransport: ['dataUrl'], async: false }]);
    const custom = { ...input, models: [{ ...input.models[0], id: 'my-own-model' }] };
    const { changed } = syncCatalogCapabilities(custom);
    expect(changed).toBe(false);
  });
});
