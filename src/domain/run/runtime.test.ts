import { describe, expect, it } from 'vitest';
import { edge, makeDoc, node, videoNode } from '../graph/testFixtures';
import { emptyStyleGuide } from '../types';
import type { ModelCapability, ProviderProfile } from '../types';
import { TEST_KEYS, TEST_PROFILES, draftRun, runningRun } from './runFixtures';
import { buildCacheContext, mergeRunRecord, nodeParams, providerKeysUnavailable, resolveModel, runCapability } from './runtime';

describe('runCapability', () => {
  it('switches an image node to the edit capability when a reference is connected', () => {
    const doc = makeDoc([node('img', 'image'), node('ref', 'image')], [edge('e1', 'ref', 'img', 'image', 'references', 'reference_image')]);
    expect(runCapability(doc, doc.nodes.img)).toBe('image.edit');
  });

  it('always runs the inpaint node with the edit capability', () => {
    const doc = makeDoc([node('p', 'inpaint')], []);
    expect(runCapability(doc, doc.nodes.p)).toBe('image.edit');
  });

  it('returns undefined for utility nodes', () => {
    const doc = makeDoc([node('note', 'note')], []);
    expect(runCapability(doc, doc.nodes.note)).toBeUndefined();
  });
});

describe('resolveModel', () => {
  it('auto-picks a model that supports the capability and keeps the provider unset', () => {
    const doc = makeDoc([node('t', 'text', { prompt: '写一段开场' })], []);
    const result = resolveModel(TEST_PROFILES, TEST_KEYS, doc.nodes.t, 'text.chat');
    // 自动路由时 providerId 留空：调用顺序由模型下各供应商的优先级决定。
    expect(result.ok && result.resolved.providerId).toBe('');
    expect(result.ok && result.resolved.providerName).toBe('自动路由');
    expect(result.ok && result.resolved.modelId).toBe('gpt-5.4-mini');
  });

  it('pins the provider when the node selected one', () => {
    const doc = makeDoc([node('t', 'text', { prompt: '写一段开场', model: 'gpt-5.4-mini', providerId: 'openai-compatible' })], []);
    const result = resolveModel(TEST_PROFILES, TEST_KEYS, doc.nodes.t, 'text.chat');
    expect(result.ok && result.resolved.providerId).toBe('openai-compatible');
    expect(result.ok && result.resolved.providerName).toBe('OpenAI 兼容中转');
  });

  it('prefers an actionable key error over CAP_NO_MODEL', () => {
    const doc = makeDoc([videoNode('v')], []);
    const result = resolveModel(TEST_PROFILES, { 'openai-compatible': true }, doc.nodes.v, 'video.generate');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issue.code).toBe('PROVIDER_KEY_MISSING');
  });

  it('rejects an explicit model that lacks the capability', () => {
    const doc = makeDoc([node('i', 'image', { providerId: 'openai-compatible', model: 'gpt-5.4-mini' })], []);
    const result = resolveModel(TEST_PROFILES, TEST_KEYS, doc.nodes.i, 'image.generate');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issue.code).toBe('PARAM_MODEL_INVALID');
  });

  it('reports CAP_NO_MODEL when no model supports the capability', () => {
    const doc = makeDoc([node('a', 'audio', { text: '台词' })], []);
    const result = resolveModel(TEST_PROFILES, TEST_KEYS, doc.nodes.a, 'video.edit');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issue.code).toBe('CAP_NO_MODEL');
  });

  it('reports PROVIDER_KEY_MISSING when a supporting provider has no key saved', () => {
    const doc = makeDoc([videoNode('v')], []);
    const result = resolveModel(TEST_PROFILES, { 'openai-compatible': true, 'minimax-h3': false }, doc.nodes.v, 'video.generate');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issue.code).toBe('PROVIDER_KEY_MISSING');
      expect(result.issue.message).toContain('MiniMax H3');
    }
  });

  /// 所有 Key 都在冷却中时不能当成「可用」：预检要拦住，别等后端报没有候选。
  it('reports a cooling key instead of treating the provider as usable', () => {
    const cooling: ProviderProfile = {
      ...TEST_PROFILES[0],
      keys: [{
        id: 'k1',
        label: '主 Key',
        keyRef: 'provider/openai-compatible/key/k1',
        enabled: true,
        status: 'cooling',
        cooldownUntil: new Date(Date.now() + 60_000).toISOString(),
        hasSecret: true,
      }],
    };
    const doc = makeDoc([node('t', 'text', { prompt: '写一段开场', model: 'gpt-5.4-mini', providerId: 'openai-compatible' })], []);
    const result = resolveModel([cooling], TEST_KEYS, doc.nodes.t, 'text.chat');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issue.code).toBe('PROVIDER_KEY_COOLING');
  });

  /// 冷却过期的 Key 立刻恢复可用。
  it('accepts a key whose cooldown has expired', () => {
    const expired: ProviderProfile = {
      ...TEST_PROFILES[0],
      keys: [{
        id: 'k1',
        label: '主 Key',
        keyRef: 'provider/openai-compatible/key/k1',
        enabled: true,
        status: 'cooling',
        cooldownUntil: new Date(Date.now() - 1_000).toISOString(),
        hasSecret: true,
      }],
    };
    const doc = makeDoc([node('t', 'text', { prompt: '写一段开场', model: 'gpt-5.4-mini', providerId: 'openai-compatible' })], []);
    const result = resolveModel([expired], TEST_KEYS, doc.nodes.t, 'text.chat');
    expect(result.ok).toBe(true);
  });
});

describe('providerKeysUnavailable', () => {
  const base = { id: 'k1', label: '主 Key', keyRef: 'ref', enabled: true, status: 'active' as const };

  it('tells apart a missing key from a cooling or an invalid one', () => {
    expect(providerKeysUnavailable('OpenAI', []).code).toBe('PROVIDER_KEY_MISSING');
    expect(providerKeysUnavailable('OpenAI', [{ ...base, hasSecret: false }]).code).toBe('PROVIDER_KEY_MISSING');
    expect(providerKeysUnavailable('OpenAI', [{ ...base, status: 'invalid', hasSecret: true }]).code).toBe('PROVIDER_KEY_INVALID');
    expect(providerKeysUnavailable('OpenAI', [{
      ...base,
      status: 'cooling',
      hasSecret: true,
      cooldownUntil: new Date(Date.now() + 60_000).toISOString(),
    }]).code).toBe('PROVIDER_KEY_COOLING');
  });
});

describe('nodeParams', () => {
  it('maps the video ratio field onto the provider parameter name', () => {
    const doc = makeDoc([videoNode('v', { mode: 'firstLast', duration: 8, resolution: '2K', aspectRatio: '16:9', generateAudio: false })], []);
    expect(nodeParams(doc.nodes.v, 'video.generate')).toEqual({
      mode: 'firstLast', duration: 8, resolution: '2K', ratio: '16:9', generateAudio: false, tier: 'final',
    });
  });

  it('clamps the candidate count into the adapter range', () => {
    const doc = makeDoc([node('i', 'image', { count: 9 })], []);
    expect(nodeParams(doc.nodes.i, 'image.generate').count).toBe(4);
  });

  it('造型变体的画幅跟着上游三视图走', () => {
    // 换装稿必须和母版设定稿同画幅：业内换装流程就是这么做的。
    const doc = makeDoc(
      [node('c', 'character', { layout: 'landscape' }), node('v', 'variant')],
      [edge('e1', 'c', 'v', 'image', 'references', 'reference_image')],
    );
    expect(nodeParams(doc.nodes.v, 'image.edit', undefined, { doc }).size).toBe('1536x1024');

    const portrait = makeDoc(
      [node('c', 'character', { layout: 'portrait' }), node('v', 'variant')],
      [edge('e1', 'c', 'v', 'image', 'references', 'reference_image')],
    );
    expect(nodeParams(portrait.nodes.v, 'image.edit', undefined, { doc: portrait }).size).toBe('1024x1536');
  });

  it('造型变体没接三视图时按横版走', () => {
    const doc = makeDoc([node('v', 'variant')], []);
    expect(nodeParams(doc.nodes.v, 'image.generate', undefined, { doc }).size).toBe('1536x1024');
  });

  it('carries the tts text so per-character pricing works', () => {
    const doc = makeDoc([node('a', 'audio', { text: '你好', voice: 'Chelsie', format: 'wav' })], []);
    expect(nodeParams(doc.nodes.a, 'audio.tts')).toEqual({ voice: 'Chelsie', format: 'wav', text: '你好' });
  });

  it('carries the catalog params rendered in the Inspector', () => {
    const audio = makeDoc([node('a', 'audio', { text: '你好', speed: 1.5 })], []);
    expect(nodeParams(audio.nodes.a, 'audio.tts', { id: 'speech-2.8-hd' })).toMatchObject({ speed: 1.5 });
    const image = makeDoc([node('i', 'image', { count: 1 })], []);
    expect(nodeParams(image.nodes.i, 'image.generate', { id: 'gpt-image-2.6-flare' })).toMatchObject({
      quality: 'auto',
    });
  });

  it('only sends the text params the protocol can read', () => {
    const doc = makeDoc([node('t', 'text', { prompt: 'hi' })], []);
    expect(nodeParams(doc.nodes.t, 'text.chat', { id: 'gpt-5.4-mini' })).toEqual({
      system: '', temperature: 0.7, maxTokens: 4096,
    });
    // 目录里没有的模型没有协议契约：读不到的参数不下发，免得白让缓存失效。
    expect(nodeParams(doc.nodes.t, 'text.chat', { id: 'my-model' })).toEqual({ system: '' });
  });

  it('falls back to the catalog voice default', () => {
    const doc = makeDoc([node('a', 'audio', { text: '你好' })], []);
    expect(nodeParams(doc.nodes.a, 'audio.tts', { id: 'speech-2.8-hd' }).voice).toBe('male-qn-qingse');
    expect(nodeParams(doc.nodes.a, 'audio.tts', { id: 'mimo-v2.5-tts' }).voice).toBe('mimo_default');
    // 节点里填了音色就用节点的。
    const custom = makeDoc([node('a', 'audio', { text: '你好', voice: 'Chelsie' })], []);
    expect(nodeParams(custom.nodes.a, 'audio.tts', { id: 'speech-2.8-hd' }).voice).toBe('Chelsie');
  });

  it('takes the native audio switch from the catalog default', () => {
    const doc = makeDoc([videoNode('v')], []);
    expect(nodeParams(doc.nodes.v, 'video.generate', { id: 'MiniMax-H3' }).generateAudio).toBe(true);
    expect(nodeParams(doc.nodes.v, 'video.generate', { id: 'doubao-seedance-2-5-260628' }).generateAudio).toBe(true);
  });

  it('takes the resolution from the catalog default', () => {
    const doc = makeDoc([videoNode('v')], []);
    const seedance = nodeParams(doc.nodes.v, 'video.generate', { id: 'doubao-seedance-2-5-260628' });
    expect(seedance.resolution).toBe('720p');
  });
});

describe('buildCacheContext', () => {
  it('keys runtime per node and leaves promptHashes empty', () => {
    const doc = makeDoc([node('t', 'text', { prompt: 'hi' }), node('note', 'note')], []);
    const ctx = buildCacheContext({ doc, runs: [], profiles: TEST_PROFILES, hasKeys: TEST_KEYS, styleGuide: emptyStyleGuide() });
    // 自动路由不进缓存键：换一家供应商不该让缓存失效。
    expect(ctx.runtime.t).toEqual({
      providerId: '', model: 'gpt-5.4-mini',
      params: { system: '', temperature: 0.7, maxTokens: 4096 },
    });
    expect(ctx.runtime.note).toBeUndefined();
    expect(ctx.promptHashes).toEqual({});
  });

  it('still records params when the model cannot be resolved', () => {
    const doc = makeDoc([videoNode('v', { duration: 9 })], []);
    const ctx = buildCacheContext({ doc, runs: [], profiles: TEST_PROFILES, hasKeys: {}, styleGuide: undefined });
    // 期望值写成字面量，不能用 nodeParams(...) 算出来：
    // 那样等于自己验自己，nodeParams 一旦回归（字段改名、丢字段、取错能力），
    // 两边会一起变，断言照样通过。
    expect(ctx.runtime.v).toEqual({
      providerId: undefined,
      model: undefined,
      params: { mode: 't2v', duration: 9, resolution: '768P', ratio: '9:16', generateAudio: false, tier: 'final' },
    });
  });
});

describe('mergeRunRecord', () => {
  it('drops a non-terminal update for an already terminal run', () => {
    const runs = { run_v: runningRun('v', 'succeeded') };
    expect(mergeRunRecord(runs, runningRun('v', 'running'))).toBeUndefined();
  });

  it('applies a terminal update over a running record', () => {
    const merged = mergeRunRecord({ run_v: runningRun('v') }, runningRun('v', 'failed'));
    expect(merged ? merged.run_v.status : '').toBe('failed');
  });
});

describe('草稿档与定稿', () => {
  const DRAFT_CAP: ModelCapability = {
    capability: 'video.generate',
    inputTransport: ['publicUrl'],
    async: true,
    supportsDraft: true,
    resolutions: ['480p', '720p', '1080p', '4k'],
  };

  it('草稿档下发 draft 标记', () => {
    const doc = makeDoc([videoNode('v', { tier: 'draft', resolution: '480p' })], []);
    const params = nodeParams(doc.nodes.v, 'video.generate', { id: 'seedance-2-5', capability: DRAFT_CAP });
    expect(params.tier).toBe('draft');
    expect(params.draft).toBe(true);
  });

  it('定稿档带上最近一次草稿样片的任务 id', () => {
    const doc = makeDoc([videoNode('v', { tier: 'finalFromDraft', resolution: '1080p' })], []);
    const params = nodeParams(
      doc.nodes.v,
      'video.generate',
      { id: 'seedance-2-5', capability: DRAFT_CAP },
      { runs: [draftRun('v', 'task-1')] },
    );
    expect(params.tier).toBe('finalFromDraft');
    expect(params.draftTaskId).toBe('task-1');
    // 定稿请求不是草稿请求，两个标记不能同时出现。
    expect(params.draft).toBeUndefined();
  });

  it('没有草稿样片时定稿不带任务 id', () => {
    const doc = makeDoc([videoNode('v', { tier: 'finalFromDraft', resolution: '1080p' })], []);
    const params = nodeParams(
      doc.nodes.v,
      'video.generate',
      { id: 'seedance-2-5', capability: DRAFT_CAP },
      { runs: [] },
    );
    expect(params.draftTaskId).toBeUndefined();
  });

  it('成片档不带任何草稿参数', () => {
    const doc = makeDoc([videoNode('v', { tier: 'final' })], []);
    const params = nodeParams(doc.nodes.v, 'video.generate', { id: 'seedance-2-5', capability: DRAFT_CAP });
    expect(params.draft).toBeUndefined();
    expect(params.draftTaskId).toBeUndefined();
  });
});

describe('画质增强', () => {
  const UPSCALE_CAP: ModelCapability = {
    capability: 'video.upscale',
    inputTransport: ['publicUrl'],
    async: true,
    resolutions: ['720p', '1080p', '2k', '4k'],
  };

  it('画质增强节点跑的是超分能力', () => {
    const doc = makeDoc([node('u', 'upscale')], []);
    expect(runCapability(doc, doc.nodes.u)).toBe('video.upscale');
  });

  it('下发目标分辨率与码率档', () => {
    const doc = makeDoc([node('u', 'upscale', { resolution: '1080p', bitrateLevel: 'high' })], []);
    const params = nodeParams(doc.nodes.u, 'video.upscale', { id: 'volc-enhance-video-standard', capability: UPSCALE_CAP });
    expect(params.resolution).toBe('1080p');
    expect(params.bitrateLevel).toBe('high');
    // 没填帧率就不下发：上游默认保持原片帧率。
    expect(params.fps).toBeUndefined();
  });
});

describe('视频翻配', () => {
  const DUB_CAP: ModelCapability = {
    capability: 'video.dub',
    inputTransport: ['publicUrl'],
    async: false,
  };

  it('翻配节点跑的是翻配能力', () => {
    const doc = makeDoc([node('d', 'dub')], []);
    expect(runCapability(doc, doc.nodes.d)).toBe('video.dub');
  });

  it('下发目标语言与人声增强档位', () => {
    const doc = makeDoc([node('d', 'dub', { targetLanguage: 'ja', dialogueEnhancement: 'high' })], []);
    const params = nodeParams(doc.nodes.d, 'video.dub', { id: 'doubao-seed-audio-1-5-261128', capability: DUB_CAP });
    expect(params.targetLanguage).toBe('ja');
    expect(params.dialogueEnhancement).toBe('high');
  });

  it('没填时按目录默认值下发', () => {
    const doc = makeDoc([node('d', 'dub', { targetLanguage: '', dialogueEnhancement: '' })], []);
    const params = nodeParams(doc.nodes.d, 'video.dub', { id: 'doubao-seed-audio-1-5-261128', capability: DUB_CAP });
    expect(params.targetLanguage).toBe('zh');
    expect(params.dialogueEnhancement).toBe('off');
  });
});
