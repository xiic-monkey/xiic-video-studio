import { describe, expect, it } from 'vitest';
import { edge, makeDoc, node } from '../graph/testFixtures';
import { prepareRun, type PrepareDeps } from './prepare';
import { TEST_KEYS, TEST_PROFILES, testProject } from './runFixtures';

/**
 * 镜头链路：拆镜 → 提示词组装 → 出片。
 *
 * 这一组测试盯的是「镜头的东西真的进了生成的提示词」：
 * 动作、台词、情绪如果没有进到下游节点的提示词里，
 * 镜头就只是一个存档，出片时模型什么都不知道。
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

const SHOT_LIST = '镜头 1\n景别：中近景\n运镜：缓慢推近\n时长：4 秒\n动作：苏晚推开门\n台词：你怎么在这。\n出场角色：苏晚\n音效：雨声\n情绪：压抑';

describe('镜头链路的提示词传递', () => {
  it('拆镜节点写下的清单能连给提示词组装节点', () => {
    const doc = makeDoc(
      [
        node('b', 'shot_breakdown', { profile: SHOT_LIST, data: '{"shots":[]}' }),
        // 补充要求留空：上游内容会自动追加，用户不用写模板变量。
        node('p', 'shot_prompt', { shotIndex: 1 }),
      ],
      [edge('e1', 'b', 'p', 'shots', 'shots', 'prompt')],
    );
    const outcome = prepareRun(doc, 'p', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    // 拆镜清单进了组装节点的提示词。
    expect(outcome.request.promptSnapshot.text).toContain('苏晚推开门');
    expect(outcome.request.promptSnapshot.text).toContain('你怎么在这。');
  });

  it('角色与环境档案一起进组装节点的提示词', () => {
    const doc = makeDoc(
      [
        node('b', 'shot_breakdown', { profile: SHOT_LIST }),
        node('c', 'character_profile', { profile: '角色：苏晚\n外貌：黑色短发，右眼下有疤' }),
        node('l', 'location_profile', { profile: '地点：暗房\n空间：地下室，只有红灯' }),
        node('p', 'shot_prompt', { shotIndex: 1 }),
      ],
      [
        edge('e1', 'b', 'p', 'shots', 'shots', 'prompt'),
        edge('e2', 'c', 'p', 'text', 'profiles', 'prompt'),
        edge('e3', 'l', 'p', 'text', 'profiles', 'prompt'),
      ],
    );
    const outcome = prepareRun(doc, 'p', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    const text = outcome.request.promptSnapshot.text;
    expect(text).toContain('苏晚推开门');
    expect(text).toContain('黑色短发，右眼下有疤');
    expect(text).toContain('地下室，只有红灯');
  });

  it('组装好的提示词直接进出片节点的提示词：动作与台词不会丢', () => {
    const doc = makeDoc(
      [
        node('p', 'shot_prompt', { shotIndex: 1, output: '中近景，缓慢推近。苏晚推开门，低声说：你怎么在这。' }),
        node('v', 'video', { prompt: '' }),
      ],
      [edge('e1', 'p', 'v', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'v', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    const text = outcome.request.promptSnapshot.text;
    expect(text).toContain('苏晚推开门');
    expect(text).toContain('你怎么在这。');
    expect(text).toContain('中近景');
  });

  it('组装节点还没跑过时，出片节点会被拦下而不是拿空提示词去花钱', () => {
    const doc = makeDoc(
      [
        node('p', 'shot_prompt', { shotIndex: 1, output: '' }),
        node('v', 'video', { prompt: '' }),
      ],
      [edge('e1', 'p', 'v', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'v', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      const codes = outcome.issues.map((issue) => issue.code);
      // 上游没有可用结果，或者提示词为空 —— 两种都要拦住。
      expect(codes).toContain('RUN_UPSTREAM_MISSING');
    }
  });

  it('拆镜节点的规范会跟着提示词一起发出去', () => {
    const doc = makeDoc(
      [
        node('b', 'shot_breakdown', { profile: SHOT_LIST }),
        node('p', 'shot_prompt', { shotIndex: 1 }),
      ],
      [edge('e1', 'b', 'p', 'shots', 'shots', 'prompt')],
    );
    const outcome = prepareRun(doc, 'p', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.promptSnapshot.text).toContain('（镜头提示词组装规范）');
    expect(outcome.request.promptSnapshot.text).toContain('本次只组装第 1 个镜头');
  });

  it('拆镜节点自己的规范里带镜头数与总时长上限', () => {
    const doc = makeDoc(
      [
        node('t', 'text_source', { text: '第一场 暗房\n苏晚推开门。' }),
        node('b', 'shot_breakdown', {}),
      ],
      [edge('e1', 't', 'b', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'b', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    const text = outcome.request.promptSnapshot.text;
    expect(text).toContain('（分镜拆解规范）');
    expect(text).toContain('3 到 12 个之间');
    expect(text).toContain('90 秒');
  });
});
