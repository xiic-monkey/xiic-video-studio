import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('@tauri-apps/api/core', () => ({
  invoke,
  convertFileSrc: (path: string) => `file://${path}`,
}));

import { makeDoc, node } from '../domain/graph/testFixtures';
import type { RunRecord } from '../domain/types';
import { useBoardStore } from '../stores/boardStore';
import { applyChapterScriptOutput, applyCharacterProfileOutput, applyLocationProfileOutput, applyLocationVariantOutput, applyScriptOutput, applyShotBreakdownOutput, applyShotPromptOutput } from './scriptWriteBack';

function run(partial: Partial<RunRecord> = {}): RunRecord {
  return {
    id: 'run_1', projectId: 'project_test', boardId: 'board_test', nodeId: 's',
    action: 'generate', cacheKey: 'k', status: 'succeeded',
    promptSnapshot: { text: '', segments: [], hash: 'h', locked: false },
    params: {}, inputAssetIds: [], outputAssetIds: ['asset_script'], selectedAssetId: 'asset_script',
    startedAt: '2026-11-25T00:00:00.000Z', ...partial,
  };
}

beforeEach(() => {
  invoke.mockReset();
  (globalThis as unknown as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
  invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'read_project_asset_text') return '{"script": "第一幕：雨夜", "beats": ["告别"]}';
    return undefined;
  });
  useBoardStore.getState().load(makeDoc([node('s', 'script', { title: '雨夜' })], []));
});

describe('applyScriptOutput', () => {
  function scriptData(): Record<string, unknown> {
    return useBoardStore.getState().board?.nodes.s.data ?? {};
  }

  it('writes the generated script and beats back into the node', async () => {
    await applyScriptOutput(run());
    const data = scriptData();
    expect(data.body).toBe('第一幕：雨夜');
    expect(data.beats).toBe('1. 告别');
  });

  it('falls back to plain text when the model ignores the json contract', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '抱歉，我无法完成。';
      return undefined;
    });
    await applyScriptOutput(run());
    const data = scriptData();
    // 兜底成正文（用户可以在 Inspector 里改），但不猜节拍。
    expect(data.body).toBe('抱歉，我无法完成。');
    expect(data.beats).toBe('');
  });

  it('ignores runs of other boards and failed runs', async () => {
    await applyScriptOutput(run({ boardId: 'other_board' }));
    await applyScriptOutput(run({ status: 'failed' }));
    expect(scriptData().body).toBe('');
  });
});

describe('applyChapterScriptOutput', () => {
  beforeEach(() => {
    invoke.mockReset();
    (globalThis as unknown as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '{"script": "第1场 暗房\\n苏晚推开门。"}';
      return undefined;
    });
    useBoardStore.getState().load(makeDoc([node('c', 'chapter_script', { title: '第 3 集' })], []));
  });

  function scriptData(): Record<string, unknown> {
    return useBoardStore.getState().board?.nodes.c.data ?? {};
  }

  it('把改编出来的正文回填到节点字段', async () => {
    await applyChapterScriptOutput(run({ nodeId: 'c' }));
    expect(scriptData().body).toBe('第1场 暗房\n苏晚推开门。');
  });

  it('模型不按 JSON 输出时按纯文本兜底', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '第1场 暗房\n苏晚推开门。';
      return undefined;
    });
    await applyChapterScriptOutput(run({ nodeId: 'c' }));
    expect(scriptData().body).toBe('第1场 暗房\n苏晚推开门。');
  });

  it('别的节点的运行结果不会写进章节改编节点', async () => {
    await applyChapterScriptOutput(run({ nodeId: 'missing' }));
    expect(scriptData().body).toBe('');
  });
});

describe('applyShotBreakdownOutput', () => {
  const SHOTS_JSON = JSON.stringify({
    shots: [{
      sceneHeading: '第 1 场 暗房 · 夜',
      framing: '中近景',
      cameraMotion: '缓慢推近',
      durationSeconds: 4,
      action: '苏晚推开门',
      dialogue: '你怎么在这。',
      characters: ['苏晚'],
      audioCue: '雨声',
      emotionalBeat: '压抑',
      hook: '',
    }],
  });

  beforeEach(() => {
    invoke.mockReset();
    (globalThis as unknown as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return SHOTS_JSON;
      return undefined;
    });
    useBoardStore.getState().load(makeDoc([node('b', 'shot_breakdown', {})], []));
  });

  function breakdownData(): Record<string, unknown> {
    return useBoardStore.getState().board?.nodes.b.data ?? {};
  }

  it('把结构化结果与分镜清单一起回填', async () => {
    await applyShotBreakdownOutput(run({ nodeId: 'b' }));
    const data = breakdownData();
    expect(data.data).toBe(SHOTS_JSON);
    const profile = String(data.profile ?? '');
    expect(profile).toContain('镜头 1');
    expect(profile).toContain('景别：中近景');
    expect(profile).toContain('时长：4 秒');
    expect(profile).toContain('台词：你怎么在这。');
  });

  it('模型返回数组时不回填：那不是一集的镜头', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '[{"action":"推门"}]';
      return undefined;
    });
    await applyShotBreakdownOutput(run({ nodeId: 'b' }));
    expect(breakdownData().profile).toBe('');
  });

  it('别的节点的运行结果不会写进拆镜节点', async () => {
    await applyShotBreakdownOutput(run({ nodeId: 'missing' }));
    expect(breakdownData().profile).toBe('');
  });
});

describe('applyShotPromptOutput', () => {
  beforeEach(() => {
    invoke.mockReset();
    (globalThis as unknown as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '{"prompt":"中近景，苏晚推门","negative":"字幕、水印"}';
      return undefined;
    });
    useBoardStore.getState().load(makeDoc([node('p', 'shot_prompt', { shotIndex: 1 })], []));
  });

  function promptData(): Record<string, unknown> {
    return useBoardStore.getState().board?.nodes.p.data ?? {};
  }

  it('把组装结果与负向约束一起回填', async () => {
    await applyShotPromptOutput(run({ nodeId: 'p' }));
    const data = promptData();
    expect(data.output).toBe('中近景，苏晚推门');
    expect(data.negative).toBe('字幕、水印');
  });

  it('代码块围栏被剥掉：围栏进了提示词会被当成画面里的字', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '```text\n中近景，苏晚推门\n```';
      return undefined;
    });
    await applyShotPromptOutput(run({ nodeId: 'p' }));
    expect(promptData().output).toBe('中近景，苏晚推门');
  });

  it('别的节点的运行结果不会写进提示词节点', async () => {
    await applyShotPromptOutput(run({ nodeId: 'missing' }));
    expect(promptData().output).toBe('');
  });
});

describe('applyCharacterProfileOutput', () => {
  const PROFILE_JSON = JSON.stringify({
    found: true,
    name: '苏晚',
    aliases: ['小晚'],
    role: '暗房管理员',
    appearance: { ageRange: '25-30岁', face: '', body: '', hair: '黑色短发', wardrobe: '', distinguishing: '' },
    personality: '沉默寡言',
    speechStyle: '',
    relations: [{ name: '陆深', relation: '同事' }],
    appearances: [],
    evidence: ['她左手腕上有一道旧疤'],
    conflicts: [],
  });

  beforeEach(() => {
    invoke.mockReset();
    (globalThis as unknown as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return PROFILE_JSON;
      return undefined;
    });
    useBoardStore.getState().load(makeDoc([node('p', 'character_profile', { characterName: '苏晚' })], []));
  });

  function profileData(): Record<string, unknown> {
    return useBoardStore.getState().board?.nodes.p.data ?? {};
  }

  it('把结构化结果与档案正文一起回填', async () => {
    await applyCharacterProfileOutput(run({ nodeId: 'p' }));
    const data = profileData();
    expect(data.data).toBe(PROFILE_JSON);
    const profile = String(data.profile ?? '');
    expect(profile).toContain('角色：苏晚（别名：小晚）');
    expect(profile).toContain('身份：暗房管理员');
    expect(profile).toContain('关系：陆深（同事）');
  });

  it('解析不出 JSON 时不回填：半截 JSON 比没有档案更糟', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '抱歉，我无法完成。';
      return undefined;
    });
    await applyCharacterProfileOutput(run({ nodeId: 'p' }));
    expect(profileData().profile).toBe('');
    expect(profileData().data).toBe('');
  });

  it('原文里没有这个角色时，档案正文明说没找到', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return JSON.stringify({ found: false });
      return undefined;
    });
    await applyCharacterProfileOutput(run({ nodeId: 'p' }));
    expect(profileData().profile).toBe('未在原文中找到角色【苏晚】。');
  });

  it('已经写过档案时，没找到也不覆盖正文', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return JSON.stringify({ found: false });
      return undefined;
    });
    useBoardStore.getState().apply({ type: 'setNodeData', nodeId: 'p', patch: { profile: '角色：苏晚\n身份：暗房管理员' } });
    await applyCharacterProfileOutput(run({ nodeId: 'p' }));
    // 用户写好的档案不能被一次「没找到」抹掉。
    expect(profileData().profile).toBe('角色：苏晚\n身份：暗房管理员');
    // 结构化结果照样记下来，供人工核对。
    expect(profileData().data).toBe(JSON.stringify({ found: false }));
  });

  it('模型返回数组时不回填：不能拿它去覆盖用户写好的档案', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '["苏晚","陆深"]';
      return undefined;
    });
    useBoardStore.getState().apply({ type: 'setNodeData', nodeId: 'p', patch: { profile: '角色：苏晚' } });
    await applyCharacterProfileOutput(run({ nodeId: 'p' }));
    expect(profileData().profile).toBe('角色：苏晚');
    expect(profileData().data).toBe('');
  });

  it('别的节点的运行结果不会写进角色拆解节点', async () => {
    await applyCharacterProfileOutput(run({ nodeId: 's' }));
    expect(profileData().profile).toBe('');
  });
});

describe('applyLocationProfileOutput', () => {
  const PROFILE_JSON = JSON.stringify({
    locations: [{ name: '暗房', description: '地下室，只有红灯', states: ['夜晚，雨'], evidence: ['她推开暗房的门。'] }],
  });

  beforeEach(() => {
    invoke.mockReset();
    (globalThis as unknown as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return PROFILE_JSON;
      return undefined;
    });
    useBoardStore.getState().load(makeDoc([node('l', 'location_profile', { sourceLabel: '第 3 章' })], []));
  });

  function profileData(): Record<string, unknown> {
    return useBoardStore.getState().board?.nodes.l.data ?? {};
  }

  it('把结构化结果与档案正文都回填到节点字段', async () => {
    await applyLocationProfileOutput(run({ nodeId: 'l' }));
    const data = profileData();
    expect(data.data).toBe(PROFILE_JSON);
    expect(String(data.profile)).toContain('地点：暗房');
    expect(String(data.profile)).toContain('状态：夜晚，雨');
  });

  it('解析不出 JSON 就不回填：半截 JSON 比没有档案更糟', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '这是一段普通文字';
      return undefined;
    });
    await applyLocationProfileOutput(run({ nodeId: 'l' }));
    expect(profileData().profile).toBe('');
  });

  it('模型返回数组时不回填：不能拿它去覆盖用户写好的档案', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '["暗房","街口"]';
      return undefined;
    });
    await applyLocationProfileOutput(run({ nodeId: 'l' }));
    expect(profileData().profile).toBe('');
    expect(profileData().data).toBe('');
  });

  it('原文里没有地点时保留已有的档案正文', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '{"locations":[]}';
      return undefined;
    });
    useBoardStore.getState().apply({ type: 'setNodeData', nodeId: 'l', patch: { profile: '地点：暗房' } });
    await applyLocationProfileOutput(run({ nodeId: 'l' }));
    expect(profileData().profile).toBe('地点：暗房');
    // 结构化结果照样记下来，供人工核对。
    expect(profileData().data).toBe('{"locations":[]}');
  });
});

describe('applyLocationVariantOutput', () => {
  beforeEach(() => {
    invoke.mockReset();
    (globalThis as unknown as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '{"locationName":"暗房","description":"雨夜的暗房，红灯在积水里晃。"}';
      return undefined;
    });
    useBoardStore.getState().load(makeDoc([node('v', 'location_variant', { locationName: '暗房', variant: '夜晚·雨' })], []));
  });

  function variantData(): Record<string, unknown> {
    return useBoardStore.getState().board?.nodes.v.data ?? {};
  }

  it('把变体描述回填到节点字段', async () => {
    await applyLocationVariantOutput(run({ nodeId: 'v' }));
    expect(String(variantData().description)).toBe('地点：暗房\n雨夜的暗房，红灯在积水里晃。');
  });

  it('模型不按 JSON 输出时按纯文本兜底', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '雨夜的暗房。';
      return undefined;
    });
    await applyLocationVariantOutput(run({ nodeId: 'v' }));
    expect(String(variantData().description)).toBe('地点：暗房\n雨夜的暗房。');
  });

  it('模型返回数组时不回填', async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'read_project_asset_text') return '["夜晚","雨"]';
      return undefined;
    });
    await applyLocationVariantOutput(run({ nodeId: 'v' }));
    expect(variantData().description).toBe('');
  });
});
