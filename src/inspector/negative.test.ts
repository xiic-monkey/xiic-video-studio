import { describe, expect, it } from 'vitest';
import { mergeNegative } from './negative';

describe('mergeNegative', () => {
  it('用户手写的负向不被预设覆盖', () => {
    // 以前点一下预设就把整段替换掉，用户写的「不要出现红色的车」直接没了。
    const merged = mergeNegative('不要出现红色的车', '文字、水印、字幕');
    expect(merged).toContain('不要出现红色的车');
    expect(merged).toContain('文字');
  });

  it('预设接在已有内容后面', () => {
    expect(mergeNegative('不要出现红色的车', '文字、水印、字幕'))
      .toBe('不要出现红色的车，文字、水印、字幕');
  });

  it('重复点同一个预设不会堆成两遍', () => {
    const once = mergeNegative('', '文字、水印');
    expect(mergeNegative(once, '文字、水印')).toBe(once);
  });

  it('两边都有的项不重复加', () => {
    expect(mergeNegative('文字、水印', '文字、水印')).toBe('文字、水印');
  });

  it('空内容也能接上', () => {
    expect(mergeNegative('', '文字、水印')).toBe('文字、水印');
    expect(mergeNegative('文字、水印', '')).toBe('文字、水印');
  });

  it('顿号是同一条约束内部的枚举，不该被拆开', () => {
    // 「文字、水印、字幕」是一条约束，拆成三条会让模型当成三条独立要求。
    expect(mergeNegative('', '文字、水印、字幕')).toBe('文字、水印、字幕');
  });

  it('中英文逗号都能切', () => {
    expect(mergeNegative('红色车, 蓝衣服', '文字')).toBe('红色车，蓝衣服，文字');
  });

  it('顿号枚举里已有个别条目不重复追加', () => {
    expect(
      mergeNegative('文字、水印', '文字、水印、字幕、logo、签名、印章'),
    ).toBe('文字、水印，字幕、logo、签名、印章');
  });
});
