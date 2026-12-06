import { describe, expect, it } from 'vitest';
import { parseShotPrompt, shotPromptContent } from './shotPrompt';

describe('镜头提示词组装', () => {
  it('按规范解析 JSON', () => {
    expect(parseShotPrompt('{"prompt":"中近景，苏晚推门","negative":"字幕、水印"}'))
      .toEqual({ prompt: '中近景，苏晚推门', negative: '字幕、水印' });
  });

  it('剥掉代码块围栏：围栏进了提示词会被当成画面里的字', () => {
    expect(parseShotPrompt('```text\n中近景，苏晚推门\n```'))
      .toEqual({ prompt: '中近景，苏晚推门', negative: '' });
  });

  it('模型没按 JSON 来时按纯文本兜底', () => {
    expect(parseShotPrompt('中近景，苏晚推门'))
      .toEqual({ prompt: '中近景，苏晚推门', negative: '' });
  });

  it('把跟在后面的负向约束拆出来', () => {
    expect(parseShotPrompt('中近景，苏晚推门\n负向：字幕、水印'))
      .toEqual({ prompt: '中近景，苏晚推门', negative: '字幕、水印' });
  });

  it('空产物按解析失败处理：半截提示词比没有更糟', () => {
    expect(parseShotPrompt('')).toBeUndefined();
    expect(parseShotPrompt('   ')).toBeUndefined();
    expect(parseShotPrompt('```\n```')).toBeUndefined();
    expect(parseShotPrompt('{"prompt":"","negative":"x"}')).toBeUndefined();
  });

  it('节点字段里的组装结果就是它的产出', () => {
    const node = { id: 'p', type: 'shot_prompt', typeVersion: 1, position: { x: 0, y: 0 }, z: 0, data: { output: '中近景，苏晚推门' } };
    expect(shotPromptContent(node as never)).toBe('中近景，苏晚推门');
    expect(shotPromptContent({ ...node, type: 'script' } as never)).toBe('');
    expect(shotPromptContent(undefined)).toBe('');
  });
});
