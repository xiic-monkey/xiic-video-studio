import { describe, expect, it } from 'vitest';
import { emptyStyleGuide } from '../domain/types';
import { node } from '../domain/graph/testFixtures';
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
});
