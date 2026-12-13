import { describe, expect, it } from 'vitest';
import type { ProviderProfile } from '../types';
import { edge, makeDoc, node } from '../graph/testFixtures';
import { prepareRun, type PrepareDeps } from './prepare';
import { TEST_KEYS, TEST_PROFILES, assetRef, succeededRun, testProject } from './runFixtures';

/**
 * 节点端口与运行管线的适配。
 *
 * 这一组盯的是「节点声明的东西真的进了请求」：
 * 负向约束走的是负向通道、模型不接受的素材要在花钱前拦住、
 * 文本节点的模式要真的改掉提示词、宫格节点的画幅要真的下发。
 */

function deps(patch: Partial<PrepareDeps> = {}): PrepareDeps {
  return {
    project: testProject,
    profiles: TEST_PROFILES,
    hasKeys: TEST_KEYS,
    runs: [],
    assets: {},
    texts: {},
    ...patch,
  };
}

/** 一个不接受任何素材输入的 TTS 模型（目录里的 TTS 都是这样）。 */
const TTS_WITHOUT_INPUTS: ProviderProfile = {
  id: 'tts-no-input',
  name: 'TTS 无素材输入',
  adapter: 'openai-compatible',
  baseUrl: 'https://tts.example/v1',
  auth: { type: 'bearer', keyRef: 'provider/tts-no-input' },
  enabled: true,
  schemaVersion: 1,
  models: [
    {
      id: 'tts-no-input-1',
      displayName: 'TTS 无素材输入',
      capabilities: [{ capability: 'audio.tts', inputTransport: [], async: false }],
    },
  ],
};

describe('节点端口与运行管线', () => {
  it('上游算好的负向约束进负向通道，不混进正向提示词', () => {
    const doc = makeDoc(
      [
        node('p', 'shot_prompt', { output: '中近景，苏晚推开门', negative: '不要字幕、水印' }),
        node('i', 'image', { prompt: '雨夜街头' }),
      ],
      [edge('e1', 'p', 'i', 'negative', 'negative', 'negative')],
    );
    const outcome = prepareRun(doc, 'i', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.promptSnapshot.negative).toContain('不要字幕、水印');
    // 负向约束不能出现在正文里：模型会把「不要字幕」当成画面里要写的东西。
    expect(outcome.request.promptSnapshot.text).not.toContain('不要字幕');
  });

  it('节点自己的负向与上游的负向会合并在一起', () => {
    const doc = makeDoc(
      [
        node('p', 'shot_prompt', { output: '中近景', negative: '不要字幕' }),
        node('i', 'image', { prompt: '雨夜街头', negative: '不要多余人物' }),
      ],
      [edge('e1', 'p', 'i', 'negative', 'negative', 'negative')],
    );
    const outcome = prepareRun(doc, 'i', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.promptSnapshot.negative).toContain('不要多余人物');
    expect(outcome.request.promptSnapshot.negative).toContain('不要字幕');
  });

  it('模型一个素材输入都不接受时，在花钱前拦下来并说清楚原因', () => {
    const doc = makeDoc(
      [
        node('a', 'audio_source', { assetId: 'asset_voice' }),
        node('t', 'audio', { text: '你好', model: 'tts-no-input-1' }),
      ],
      [edge('e1', 'a', 't', 'audio', 'referenceAudio', 'reference_audio')],
    );
    const outcome = prepareRun(doc, 't', deps({
      profiles: [TTS_WITHOUT_INPUTS, ...TEST_PROFILES],
      hasKeys: { ...TEST_KEYS, 'tts-no-input': true },
      assets: { asset_voice: assetRef('asset_voice', 'audio', 'audio/mpeg') },
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.map((issue) => issue.code)).toContain('CAP_INPUT_UNSUPPORTED');
      expect(outcome.issues.map((issue) => issue.message).join('；')).not.toContain('S3');
    }
  });

  it('文本节点的「改写」模式真的会改掉提示词', () => {
    const doc = makeDoc([node('t', 'text', { prompt: '把这段改得更简洁', mode: 'rewrite' })], []);
    const outcome = prepareRun(doc, 't', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.promptSnapshot.text).toContain('（文本改写规范）');
  });

  it('文本节点的「生成」模式不会带上改写规范', () => {
    const doc = makeDoc([node('t', 'text', { prompt: '写一段雨夜', mode: 'generate' })], []);
    const outcome = prepareRun(doc, 't', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.promptSnapshot.text).toContain('（文本生成规范）');
    expect(outcome.request.promptSnapshot.text).not.toContain('（文本改写规范）');
  });

  it('转面与九宫格按各自合适的画幅出图', () => {
    const turnaround = prepareRun(makeDoc([node('t', 'turnaround', { prompt: '角色描述' })], []), 't', deps());
    if (!turnaround.ok) throw new Error(turnaround.issues.map((issue) => issue.message).join('；'));
    expect(turnaround.request.params.size).toBe('1536x1024');

    const expression = prepareRun(makeDoc([node('e', 'expression', { prompt: '角色描述' })], []), 'e', deps());
    if (!expression.ok) throw new Error(expression.issues.map((issue) => issue.message).join('；'));
    expect(expression.request.params.size).toBe('1024x1024');
  });

  it('节点规范更新后不再静默复用旧结果，但要用户确认才花钱', () => {
    const doc = makeDoc([node('c', 'character', { prompt: '角色描述' })], []);
    const first = prepareRun(doc, 'c', deps());
    if (!first.ok) throw new Error(first.issues.map((issue) => issue.message).join('；'));
    const oldRun = {
      ...succeededRun('c', 'asset_old', first.request.cacheKey),
      promptSnapshot: {
        text: '旧结果', segments: [], hash: 'h', locked: false, templateVersion: '旧规范版本',
      },
    };
    const second = prepareRun(doc, 'c', deps({ runs: [oldRun] }));
    if (!second.ok) throw new Error(second.issues.map((issue) => issue.message).join('；'));
    // 不静默复用：走确认流程，费用由用户确认。
    expect(second.cached).toBe(false);
    expect(second.request.cachedAssetId).toBeUndefined();
    expect(second.warnings.map((issue) => issue.code)).toContain('TEMPLATE_CHANGED');
    // 缓存键不变：旧结果不会被判成「已过期」，也不会自动作废。
    expect(second.request.cacheKey).toBe(first.request.cacheKey);
  });
});
