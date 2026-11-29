import { describe, expect, it } from 'vitest';
import {
  PROVIDER_CATEGORY_LABELS,
  PROVIDER_CATEGORY_ORDER,
  PROVIDER_TEMPLATES,
} from './providerTemplates';
import {
  profileFromTemplate,
  providerTemplates,
  templateForProfile,
} from './providerCatalog';

describe('内置供应商清单', () => {
  it('id 不重复，Base URL 与分类都合法', () => {
    const ids = new Set<string>();
    for (const template of PROVIDER_TEMPLATES) {
      expect(ids.has(template.id)).toBe(false);
      ids.add(template.id);
      expect(template.baseUrl).toMatch(/^https:\/\//);
      expect(template.baseUrl.endsWith('/')).toBe(false);
      expect(PROVIDER_CATEGORY_LABELS[template.category]).toBeTruthy();
    }
  });

  it('每家都说明了它属于哪一类，用户才知道能不能接', () => {
    for (const template of PROVIDER_TEMPLATES) {
      expect(PROVIDER_CATEGORY_ORDER).toContain(template.category);
    }
  });

  it('订阅套餐要单列出来：MiniMax Token Plan 在清单里', () => {
    const tokenPlan = PROVIDER_TEMPLATES.find((template) => template.id === 'minimax-token-plan');
    expect(tokenPlan).toBeTruthy();
    expect(tokenPlan?.category).toBe('subscription');
    expect(tokenPlan?.baseUrl).toBe('https://api.minimaxi.com');
    // 国内开放平台与 Token Plan 共用地址，note 要说明。
    expect(tokenPlan?.note).toContain('Token Plan');
  });

  it('清单覆盖多家国内与海外厂商', () => {
    const ids = PROVIDER_TEMPLATES.map((template) => template.id);
    for (const expected of [
      'openai', 'anthropic', 'google-gemini', 'deepseek', 'xai',
      'aliyun-bailian', 'volcengine-ark', 'zhipu', 'moonshot',
      'minimax', 'minimax-cn', 'siliconflow', 'openrouter',
    ]) {
      expect(ids).toContain(expected);
    }
  });
});

describe('目录与模型目录合并', () => {
  it('模型目录里的模型自动并进对应供应商', () => {
    const templates = providerTemplates();
    const openai = templates.find((template) => template.id === 'openai');
    expect(openai?.models.map((item) => item.id)).toContain('gpt-6-astra');
    const minimax = templates.find((template) => template.id === 'minimax');
    expect(minimax?.models.map((item) => item.id)).toContain('MiniMax-H3');
  });

  it('目录外的模型也能接入：能力与协议按清单给', () => {
    const template = PROVIDER_TEMPLATES.find((item) => item.id === 'zhipu')!;
    const profile = profileFromTemplate(template, []);
    const model = profile.models.find((item) => item.id === 'glm-4.6');
    expect(model).toBeTruthy();
    expect(model?.protocols?.['text.chat']).toBe('openai-chat');
    expect(model?.capabilities.map((item) => item.capability)).toContain('text.chat');
  });

  it('MiniMax CN 站能拿到 MiniMax 视频与语音模型', () => {
    const template = PROVIDER_TEMPLATES.find((item) => item.id === 'minimax-cn')!;
    const profile = profileFromTemplate(template, []);
    const tts = profile.models.find((item) => item.id === 'speech-2.8-hd');
    expect(tts?.protocols?.['audio.tts']).toBe('minimax-tts');
  });

  it('已配置的供应商能找回它的目录条目', () => {
    const template = PROVIDER_TEMPLATES.find((item) => item.id === 'openrouter')!;
    const profile = profileFromTemplate(template, []);
    expect(templateForProfile(profile)?.id).toBe('openrouter');
  });
});
