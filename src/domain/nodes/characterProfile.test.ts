import { describe, expect, it } from 'vitest';
import { formatCharacterProfile, parseCharacterProfile } from './characterProfile';

const RAW = JSON.stringify({
  found: true,
  name: '苏晚',
  aliases: ['小晚'],
  role: '暗房管理员',
  appearance: {
    ageRange: '25-30岁', face: '瘦削', body: '中等偏高',
    hair: '黑色短发', wardrobe: '深色风衣', distinguishing: '左手腕有旧疤',
  },
  personality: '沉默寡言，观察力强',
  speechStyle: '短句，少用感叹',
  relations: [{ name: '陆深', relation: '同事' }],
  appearances: [{ scene: '第3章 暗房', summary: '她推开暗房门' }],
  evidence: ['她左手腕上有一道旧疤'],
  conflicts: ['第3章穿风衣，第8章写她穿红裙'],
});

describe('角色档案解析', () => {
  it('按 JSON 契约读出角色设定', () => {
    const profile = parseCharacterProfile(RAW)!;
    expect(profile.found).toBe(true);
    expect(profile.name).toBe('苏晚');
    expect(profile.aliases).toEqual(['小晚']);
    expect(profile.appearance.distinguishing).toBe('左手腕有旧疤');
    expect(profile.relations).toEqual([{ name: '陆深', relation: '同事' }]);
    expect(profile.evidence).toEqual(['她左手腕上有一道旧疤']);
    expect(profile.conflicts).toHaveLength(1);
  });

  it('模型返回数组时按解析失败处理：那不是一份档案', () => {
    // 数组会骗过 typeof 判断，解析出来是空的；
    // 若当成「空档案」回填，用户手写的设定就被抹掉了。
    expect(parseCharacterProfile('["苏晚","陆深"]')).toBeUndefined();
    expect(parseCharacterProfile('{}')).toBeUndefined();
  });

  it('模型没写 found 但填了关系表，也算找到了这个人', () => {
    // 只填 relations 说明模型认出了这个角色；
    // 早先只看 name/role/evidence，会把它误判成「没找到」而丢掉有效内容。
    const profile = parseCharacterProfile('{"relations":[{"name":"陆深","relation":"同事"}]}');
    expect(profile?.found).toBe(true);
    expect(profile?.relations).toHaveLength(1);
  });

  it('模型明确说没找到时仍算一次有效结果', () => {
    const profile = parseCharacterProfile('{"found":false}');
    expect(profile?.found).toBe(false);
  });

  it('剥掉模型裹在 JSON 外面的代码块', () => {
    const profile = parseCharacterProfile(`\`\`\`json\n${RAW}\n\`\`\``)!;
    expect(profile.name).toBe('苏晚');
  });

  it('解析不出来时返回 undefined：宁可不回填，也不要半截 JSON', () => {
    expect(parseCharacterProfile('抱歉，我无法完成。')).toBeUndefined();
    expect(parseCharacterProfile('')).toBeUndefined();
  });

  it('字段类型不对时按空值处理，不让脏数据进档案', () => {
    const profile = parseCharacterProfile('{"found":true,"name":123,"aliases":"小晚","appearance":"不是对象"}')!;
    expect(profile.name).toBe('');
    expect(profile.aliases).toEqual([]);
    expect(profile.appearance.ageRange).toBe('');
  });

  it('模型忘了写 found 时，按抽出的内容推断', () => {
    const profile = parseCharacterProfile('{"name":"陆深","role":"医生"}')!;
    expect(profile.found).toBe(true);
    const empty = parseCharacterProfile('{"found":false}')!;
    expect(empty.found).toBe(false);
  });
});

describe('角色档案正文', () => {
  it('摊平成下游能直接用的提示词文本', () => {
    const text = formatCharacterProfile(parseCharacterProfile(RAW)!, '苏晚');
    expect(text).toContain('角色：苏晚（别名：小晚）');
    expect(text).toContain('身份：暗房管理员');
    expect(text).toContain('年龄25-30岁');
    expect(text).toContain('服装深色风衣');
    expect(text).toContain('性格：沉默寡言，观察力强');
    expect(text).toContain('关系：陆深（同事）');
    expect(text).toContain('出场：第3章 暗房 — 她推开暗房门');
    expect(text).toContain('「她左手腕上有一道旧疤」');
    expect(text).toContain('原文冲突：');
  });

  it('空字段整行省略，不留下「外貌：」这种空壳', () => {
    const text = formatCharacterProfile(parseCharacterProfile('{"found":true,"name":"陆深"}')!, '陆深');
    expect(text).toBe('角色：陆深');
    expect(text).not.toContain('外貌：');
    expect(text).not.toContain('性格：');
  });

  it('原文里没有这个角色时明说没找到', () => {
    const text = formatCharacterProfile(parseCharacterProfile('{"found":false,"name":""}')!, '苏晚');
    expect(text).toBe('未在原文中找到角色【苏晚】。');
  });
});
