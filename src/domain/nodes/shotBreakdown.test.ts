import { describe, expect, it } from 'vitest';
import {
  MAX_SHOTS, MAX_SHOT_SECONDS, MAX_TOTAL_SECONDS, MIN_SHOTS,
  formatShotBreakdown, parseShotBreakdown, shotBreakdownContent,
} from './shotBreakdown';

describe('AI 拆镜', () => {
  it('解析出镜头的全部结构字段', () => {
    const result = parseShotBreakdown(JSON.stringify({
      shots: [{
        sceneHeading: '第 1 场 暗房 · 夜',
        framing: '中近景',
        cameraMotion: '缓慢推近',
        durationSeconds: 4,
        action: '苏晚推开门，红灯在积水里晃动',
        dialogue: '你怎么在这。',
        characters: ['苏晚'],
        audioCue: '雨声与电流嗡鸣',
        emotionalBeat: '压抑',
        hook: '门后站着的人',
      }],
    }));
    expect(result?.shots).toHaveLength(1);
    expect(result?.shots[0]).toMatchObject({
      sceneHeading: '第 1 场 暗房 · 夜',
      framing: '中近景',
      cameraMotion: '缓慢推近',
      durationSeconds: 4,
      action: '苏晚推开门，红灯在积水里晃动',
      dialogue: '你怎么在这。',
      characters: ['苏晚'],
      audioCue: '雨声与电流嗡鸣',
      emotionalBeat: '压抑',
      hook: '门后站着的人',
    });
  });

  it('模型返回数组时按解析失败处理：那不是一集的镜头', () => {
    expect(parseShotBreakdown('[{"action":"推门"}]')).toBeUndefined();
  });

  it('没有 shots 数组时按解析失败处理', () => {
    expect(parseShotBreakdown('{"something":1}')).toBeUndefined();
    expect(parseShotBreakdown('这不是 JSON')).toBeUndefined();
  });

  it('丢掉没有动作的镜头：拍不出来的镜头留着只会污染下游', () => {
    const result = parseShotBreakdown(JSON.stringify({
      shots: [{ action: '推门' }, { framing: '特写' }, { action: '   ' }],
    }));
    expect(result?.shots).toHaveLength(1);
    expect(result?.shots[0].action).toBe('推门');
  });

  it('全部镜头都没有动作时按解析失败处理，不回填空清单', () => {
    expect(parseShotBreakdown(JSON.stringify({ shots: [{ framing: '特写' }] }))).toBeUndefined();
  });

  it('时长被夹在 1 到 8 秒之间', () => {
    const result = parseShotBreakdown(JSON.stringify({
      shots: [{ action: 'a', durationSeconds: 30 }, { action: 'b', durationSeconds: 0 }],
    }));
    expect(result?.shots[0].durationSeconds).toBe(MAX_SHOT_SECONDS);
    expect(result?.shots[1].durationSeconds).toBe(1);
  });

  it('缺时长时按 3 秒算', () => {
    const result = parseShotBreakdown(JSON.stringify({ shots: [{ action: 'a' }] }));
    expect(result?.shots[0].durationSeconds).toBe(3);
  });

  it('镜头数超过上限时截断', () => {
    const shots = Array.from({ length: 20 }, (_, index) => ({ action: `动作${index}` }));
    const result = parseShotBreakdown(JSON.stringify({ shots }));
    expect(result?.shots).toHaveLength(MAX_SHOTS);
  });

  it('清单正文每镜一段，空字段整行省略', () => {
    const text = formatShotBreakdown({
      shots: [
        { sceneHeading: '', framing: '中景', cameraMotion: '静止', durationSeconds: 3, action: '苏晚推门', dialogue: '', characters: ['苏晚'], audioCue: '', emotionalBeat: '', hook: '' },
        { sceneHeading: '第 2 场 街口 · 夜', framing: '', cameraMotion: '', durationSeconds: 5, action: '车灯扫过', dialogue: '等等。', characters: [], audioCue: '引擎声', emotionalBeat: '不安', hook: '' },
      ],
    });
    const blocks = text.split('\n\n');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toContain('镜头 1');
    expect(blocks[0]).toContain('景别：中景');
    expect(blocks[0]).toContain('时长：3 秒');
    expect(blocks[0]).not.toContain('台词：');
    expect(blocks[0]).not.toContain('音效：');
    expect(blocks[1]).toContain('场次：第 2 场 街口 · 夜');
    expect(blocks[1]).toContain('台词：等等。');
  });

  it('同样的镜头每次都产出同构文本：下游缓存键才稳定', () => {
    const breakdown = { shots: [{ sceneHeading: '', framing: '中景', cameraMotion: '静止', durationSeconds: 3, action: '推门', dialogue: '', characters: [], audioCue: '', emotionalBeat: '', hook: '' }] };
    expect(formatShotBreakdown(breakdown)).toBe(formatShotBreakdown(breakdown));
  });

  it('节点字段里的清单正文就是它的产出', () => {
    const node = { id: 'b', type: 'shot_breakdown', typeVersion: 1, position: { x: 0, y: 0 }, z: 0, data: { profile: '镜头 1\n景别：中景' } };
    expect(shotBreakdownContent(node as never)).toBe('镜头 1\n景别：中景');
    expect(shotBreakdownContent({ ...node, type: 'script' } as never)).toBe('');
    expect(shotBreakdownContent(undefined)).toBe('');
  });

  it('规范里的镜头数与总时长上限是明确的', () => {
    expect(MIN_SHOTS).toBe(3);
    expect(MAX_SHOTS).toBe(12);
    expect(MAX_TOTAL_SECONDS).toBe(90);
  });
});
