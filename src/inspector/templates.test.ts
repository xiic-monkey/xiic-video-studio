import { describe, expect, it } from 'vitest';
import { appendTemplate, defaultTemplateName, promptFieldKey } from './templates';
import { node } from '../domain/graph/testFixtures';

describe('promptFieldKey', () => {
  it('带 prompt 字段的节点用 prompt', () => {
    expect(promptFieldKey(node('i', 'image'))).toBe('prompt');
  });

  it('文本素材节点用 text', () => {
    expect(promptFieldKey(node('t', 'text_source'))).toBe('text');
  });

  it('音频节点的 text 是台词，没有模板入口', () => {
    expect(promptFieldKey(node('a', 'audio'))).toBeUndefined();
  });
});

describe('appendTemplate', () => {
  it('空正文直接放模板', () => {
    expect(appendTemplate('', '雨夜街道')).toBe('雨夜街道');
  });

  it('已有正文时追加在后面，空一行分隔', () => {
    expect(appendTemplate('一个女人站在街口', '雨夜街道')).toBe('一个女人站在街口\n\n雨夜街道');
  });

  it('正文尾部有空白时先收干净', () => {
    expect(appendTemplate('正文  \n\n', '模板')).toBe('正文\n\n模板');
  });

  it('模板为空时什么都不做', () => {
    expect(appendTemplate('正文', '   ')).toBe('正文');
  });
});

describe('defaultTemplateName', () => {
  it('取第一行前 12 个字', () => {
    expect(defaultTemplateName('雨夜街道，霓虹反光\n第二行')).toBe('雨夜街道，霓虹反光');
    expect(defaultTemplateName('一二三四五六七八九十一二三四五六')).toBe('一二三四五六七八九十一二');
  });
});
