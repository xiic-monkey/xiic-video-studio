import { describe, expect, it } from 'vitest';
import { formatLocationProfile, locationBlocks, parseLocationProfile, pickLocationBlock } from './locationProfile';

describe('location profile', () => {
  it('parses the locations out of the model output', () => {
    const profile = parseLocationProfile('{"locations":[{"name":"暗房","description":"地下室，只有红灯","states":["夜晚，雨"],"evidence":["她推开暗房的门。"]}]}');
    expect(profile?.locations).toHaveLength(1);
    expect(profile?.locations[0]).toEqual({
      name: '暗房',
      description: '地下室，只有红灯',
      states: ['夜晚，雨'],
      evidence: ['她推开暗房的门。'],
    });
  });

  it('ignores locations without a name: 主体库靠名字归并同一个地方', () => {
    const profile = parseLocationProfile('{"locations":[{"description":"没有名字"},{"name":"  ","description":"空名字"},{"name":"暗房"}]}');
    expect(profile?.locations.map((item) => item.name)).toEqual(['暗房']);
  });

  it('drops dirty fields instead of failing the whole profile', () => {
    const profile = parseLocationProfile('{"locations":[{"name":"暗房","description":123,"states":["夜晚",null,"  "],"evidence":"不是数组"}]}');
    expect(profile?.locations[0]).toEqual({ name: '暗房', description: '', states: ['夜晚'], evidence: [] });
  });

  it('rejects an array and a missing locations list: 没给地点清单不等于原文里没地点', () => {
    expect(parseLocationProfile('["暗房","街口"]')).toBeUndefined();
    expect(parseLocationProfile('{}')).toBeUndefined();
    // 明确给空数组是合法回答：原文里确实没有地点。
    expect(parseLocationProfile('{"locations":[]}')?.locations).toEqual([]);
  });

  it('returns undefined when the output is not JSON: 半截 JSON 比没有档案更糟', () => {
    expect(parseLocationProfile('这是一段普通文字')).toBeUndefined();
    expect(parseLocationProfile('{"locations":[')).toBeUndefined();
  });

  it('formats the profile into prompt-friendly text and omits empty fields', () => {
    const profile = parseLocationProfile('{"locations":[{"name":"暗房","description":"地下室，只有红灯","states":["夜晚，雨","白天，晴"],"evidence":["她推开暗房的门。"]},{"name":"街口"}]}');
    const text = formatLocationProfile(profile!);
    expect(text).toContain('地点：暗房');
    expect(text).toContain('空间：地下室，只有红灯');
    expect(text).toContain('状态：夜晚，雨；白天，晴');
    expect(text).toContain('「她推开暗房的门。」');
    // 没写空间的地点不占一行空位。
    expect(text).toContain('地点：街口');
    expect(text.split('\n').filter((line) => line.startsWith('空间：'))).toHaveLength(1);
  });

  it('says so when the chapter has no location', () => {
    expect(formatLocationProfile({ locations: [] })).toBe('原文里没有出现拍摄地点。');
  });
});

describe('环境档案按地点取段', () => {
  const profile = formatLocationProfile({
    locations: [
      { name: '暗房', description: '地下室，只有红灯', states: ['夜晚，雨'], evidence: ['她推开暗房的门。'] },
      { name: '街口', description: '便利店招牌在闪', states: [], evidence: [] },
    ],
  });

  it('把档案切成地点段落', () => {
    const blocks = locationBlocks(profile);
    expect(blocks.map((block) => block.name)).toEqual(['暗房', '街口']);
    expect(blocks[0].text).toContain('空间：地下室，只有红灯');
  });

  it('取出来的一段不含原文佐证：那是给人核对的引文，不该进画面', () => {
    const block = pickLocationBlock(profile, '暗房');
    expect(block?.text).toContain('地点：暗房');
    expect(block?.text).toContain('空间：地下室，只有红灯');
    expect(block?.text).not.toContain('原文佐证');
    expect(block?.text).not.toContain('她推开暗房的门。');
  });

  it('找不到地点时返回 undefined，不猜', () => {
    expect(pickLocationBlock(profile, '天台')).toBeUndefined();
    expect(pickLocationBlock(profile, '  ')).toBeUndefined();
  });

  it('不是「地点：」开头的结构化档案就不认', () => {
    expect(locationBlocks('地下室，只有红灯，晾衣绳横在头顶')).toEqual([]);
  });
});
