import { describe, expect, it } from 'vitest';
import { emptyStyleGuide } from '../domain/types';
import { edge, makeDoc, node } from '../domain/graph/testFixtures';
import { promptPreview } from './model';

describe('inspector model', () => {
  it('compiles style variables and honors a locked override', () => {
    const style = { ...emptyStyleGuide(), visualStyle: '冷色电影感' };
    const image = node('n', 'image', { prompt: '{{style.visualStyle}}，雨夜' });
    expect(promptPreview(image, style).text).toBe('冷色电影感，雨夜');
    const locked = { ...image, data: { ...image.data, promptLocked: true, promptOverride: '锁定文本' } };
    expect(promptPreview(locked, style).text).toBe('锁定文本');
    expect(promptPreview(locked, style).locked).toBe(true);
  });

  it('预览的负向包含上游负向端口的内容', () => {
    // 上游出片节点的负向写在它自己的字段里，连到下游的负向端口。
    // 预览必须能看到它：不然用户看到的负向比实际发出去的少一截，
    // 会以为约束没生效。
    const upstream = node('sp', 'shot_prompt', { negative: '不要出现红色的车' });
    const image = node('n', 'image', { prompt: '雨夜街头' });
    const doc = makeDoc([upstream, image], [
      edge('e1', 'sp', 'n', 'negative', 'negative', 'negative'),
    ]);
    const preview = promptPreview(image, emptyStyleGuide(), doc);
    expect(preview.negative).toContain('不要出现红色的车');
  });

  it('没有上游负向时，预览的负向就是节点自己写的', () => {
    const image = node('n', 'image', { prompt: '雨夜', negative: '文字、水印' });
    const preview = promptPreview(image, emptyStyleGuide(), makeDoc([image], []));
    expect(preview.negative).toBe('文字、水印');
  });
});
