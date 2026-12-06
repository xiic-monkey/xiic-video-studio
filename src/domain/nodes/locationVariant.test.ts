import { describe, expect, it } from 'vitest';
import { formatLocationVariant, parseLocationVariant } from './locationVariant';

describe('location variant', () => {
  it('parses the location name and description', () => {
    const variant = parseLocationVariant('{"locationName":"暗房","description":"雨夜的暗房，红灯在积水里晃。"}');
    expect(variant).toEqual({ locationName: '暗房', description: '雨夜的暗房，红灯在积水里晃。' });
  });

  it('falls back to plain text when the model does not wrap the JSON', () => {
    const variant = parseLocationVariant('  雨夜的暗房，红灯在积水里晃。  ');
    expect(variant?.description).toBe('雨夜的暗房，红灯在积水里晃。');
    expect(variant?.locationName).toBe('');
  });

  it('falls back to plain text when the description field is empty', () => {
    const variant = parseLocationVariant('{"locationName":"暗房","description":""}');
    expect(variant?.locationName).toBe('暗房');
    expect(variant?.description).toContain('{"locationName"');
  });

  it('rejects an array: 模型跑偏成数组时不是一段描述', () => {
    expect(parseLocationVariant('["夜晚","雨"]')).toBeUndefined();
  });

  it('formats the variant with the location name from the node', () => {
    const text = formatLocationVariant({ locationName: '', description: '雨夜的暗房。' }, '暗房');
    expect(text).toBe('地点：暗房\n雨夜的暗房。');
  });

  it('keeps the description alone when there is no location name at all', () => {
    expect(formatLocationVariant({ locationName: '', description: '一段描述' }, '')).toBe('一段描述');
  });
});
