// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import type { ComponentProps } from 'react';
import { createNode } from '../domain/nodes/definitions';
import { NodeCard } from './NodeCard';

afterEach(cleanup);

function renderCard(data: Record<string, unknown>, type = 'character_profile') {
  const domain = createNode(type, { x: 0, y: 0 }, data);
  const props = { data: { domain, stale: false }, selected: false } as unknown as ComponentProps<typeof NodeCard>;
  render(
    <ReactFlowProvider>
      <NodeCard {...props} />
    </ReactFlowProvider>,
  );
}

describe('角色拆解节点卡片', () => {
  it('显示角色名、档案摘要与来源标记', () => {
    renderCard({
      characterName: '苏晚',
      sourceLabel: '第 3 章 暗房',
      profile: '角色：苏晚（别名：小晚）\n身份：暗房管理员',
    });
    expect(screen.getByText('角色拆解')).toBeTruthy();
    expect(screen.getByText('苏晚')).toBeTruthy();
    expect(screen.getByText(/角色：苏晚/)).toBeTruthy();
    expect(screen.getByText('第 3 章 暗房')).toBeTruthy();
  });

  it('还没拆出档案时给出提示，而不是空白卡片', () => {
    renderCard({ characterName: '陆深' });
    expect(screen.getByText('陆深')).toBeTruthy();
    expect(screen.getByText(/档案为空/)).toBeTruthy();
  });
});

describe('章节改编节点卡片', () => {
  it('显示集标题、行数与「写入剧本库」按钮', () => {
    renderCard({ title: '第 3 集 暗房', body: '第1场 暗房\n苏晚推开门。' }, 'chapter_script');
    expect(screen.getByText('第 3 集 暗房')).toBeTruthy();
    expect(screen.getByText('2 行')).toBeTruthy();
    const button = screen.getByRole('button', { name: '写入剧本库' }) as HTMLButtonElement;
    expect(button).toBeTruthy();
  });

  it('还没有正文时不给写按钮可用', () => {
    renderCard({ title: '第 3 集 暗房' }, 'chapter_script');
    expect(screen.getByText(/还没有剧本/)).toBeTruthy();
    const button = screen.getByRole('button', { name: '写入剧本库' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });
});

describe('环境拆解节点卡片', () => {
  it('显示地点数量与「写入主体库」按钮', () => {
    renderCard({
      sourceLabel: '第 3 章',
      profile: '地点：暗房\n空间：地下室，只有红灯',
      data: JSON.stringify({ locations: [{ name: '暗房', description: '地下室，只有红灯' }] }),
    }, 'location_profile');
    expect(screen.getByText('暗房')).toBeTruthy();
    expect(screen.getByText('1 个地点')).toBeTruthy();
    expect(screen.getByRole('button', { name: '写入主体库' })).toBeTruthy();
  });

  it('还没有档案时不给写按钮可用', () => {
    renderCard({ sourceLabel: '第 3 章' }, 'location_profile');
    expect(screen.getByText(/还没有环境档案/)).toBeTruthy();
    const button = screen.getByRole('button', { name: '写入主体库' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });
});

describe('环境变体节点卡片', () => {
  it('显示地点名、变体要求与写入按钮', () => {
    renderCard({
      locationName: '暗房',
      variant: '夜晚·雨·破败',
      description: '雨夜的暗房，红灯在积水里晃。',
    }, 'location_variant');
    expect(screen.getByText('暗房')).toBeTruthy();
    expect(screen.getByText('夜晚·雨·破败')).toBeTruthy();
    expect(screen.getByRole('button', { name: '写入主体库' })).toBeTruthy();
  });

  it('没有地点名时不给写按钮可用', () => {
    renderCard({ variant: '夜晚' }, 'location_variant');
    const button = screen.getByRole('button', { name: '写入主体库' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });
});

describe('场景设定图节点卡片', () => {
  it('显示地点、版式、画幅与状态', () => {
    renderCard({ locationName: '暗房', layout: 'angles', state: '夜晚·雨', size: '1536x1024', prompt: '地下室，只有红灯' }, 'scene');
    expect(screen.getByText('场景设定图')).toBeTruthy();
    expect(screen.getByText('暗房')).toBeTruthy();
    expect(screen.getByText('四视角')).toBeTruthy();
    expect(screen.getByText('横版')).toBeTruthy();
    expect(screen.getByText('夜晚·雨')).toBeTruthy();
  });
});

describe('场景角色合成节点卡片', () => {
  it('显示地点、画幅与画面要求', () => {
    renderCard({ locationName: '暗房', size: '1536x1024', prompt: '她站在红灯下' }, 'scene_cast');
    expect(screen.getByText('场景角色合成')).toBeTruthy();
    expect(screen.getByText('暗房')).toBeTruthy();
    expect(screen.getByText('横版')).toBeTruthy();
    expect(screen.getByText('她站在红灯下')).toBeTruthy();
  });
});

describe('造型变体节点卡片', () => {
  it('显示变体类型与版式', () => {
    renderCard({ variant: 'outfit', note: '婚纱', layout: 'landscape' }, 'variant');
    expect(screen.getByText('造型变体')).toBeTruthy();
    expect(screen.getByText('服装')).toBeTruthy();
    // 版式要和三视图一样标出来：两张稿子摆在一起能看出是不是同一套版式。
    expect(screen.getByText('横版')).toBeTruthy();
    expect(screen.getByText('婚纱')).toBeTruthy();
  });
});

describe('角色拆解节点卡片的写入按钮', () => {
  it('有档案时给出「写入主体库」按钮', () => {
    renderCard({ characterName: '苏晚', profile: '角色：苏晚\n身份：暗房管理员' });
    const button = screen.getByRole('button', { name: '写入主体库' }) as HTMLButtonElement;
    expect(button).toBeTruthy();
  });

  it('还没有档案时不给写按钮可用', () => {
    renderCard({ characterName: '苏晚' });
    const button = screen.getByRole('button', { name: '写入主体库' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('写过了就变成「更新主体库」', () => {
    renderCard({ characterName: '苏晚', profile: '角色：苏晚', written: { 苏晚: { id: 's1', descriptor: '角色：苏晚' } } });
    expect(screen.getByRole('button', { name: '更新主体库' })).toBeTruthy();
  });
});

describe('AI 拆镜节点卡片', () => {
  it('显示镜头数与总时长', () => {
    renderCard({
      profile: '镜头 1\n景别：中景\n时长：4 秒',
      data: JSON.stringify({
        shots: [
          { action: '推门', durationSeconds: 4 },
          { action: '转身', durationSeconds: 3 },
        ],
      }),
    }, 'shot_breakdown');
    expect(screen.getByText('2 个镜头')).toBeTruthy();
    expect(screen.getByText('2 镜')).toBeTruthy();
    expect(screen.getByText('共 7 秒')).toBeTruthy();
  });

  it('还没拆出镜头时给出提示，而不是空白卡片', () => {
    renderCard({}, 'shot_breakdown');
    expect(screen.getByText(/还没有分镜清单/)).toBeTruthy();
  });
});

describe('镜头提示词节点卡片', () => {
  it('显示组装的是第几镜与字数', () => {
    renderCard({ shotIndex: 2, output: '中近景，苏晚推门' }, 'shot_prompt');
    expect(screen.getByText('第 2 镜提示词')).toBeTruthy();
    expect(screen.getByText(/中近景/)).toBeTruthy();
    expect(screen.getByText(/字$/)).toBeTruthy();
  });

  it('没填镜头序号时显示整集提示词', () => {
    renderCard({ shotIndex: 0, output: '中近景，苏晚推门' }, 'shot_prompt');
    expect(screen.getByText('整集提示词')).toBeTruthy();
  });

  it('还没组装时给出提示，而不是空白卡片', () => {
    renderCard({ shotIndex: 1 }, 'shot_prompt');
    expect(screen.getByText(/还没有组装结果/)).toBeTruthy();
  });
});

describe('视频翻配节点卡片', () => {
  it('显示目标语言与人声增强档位', () => {
    renderCard({ targetLanguage: 'fr', dialogueEnhancement: 'medium' }, 'dub');
    expect(screen.getByText('视频翻配')).toBeTruthy();
    expect(screen.getByText('法语')).toBeTruthy();
    expect(screen.getByText('中度')).toBeTruthy();
  });

  it('还没翻配时给出提示，而不是空白卡片', () => {
    renderCard({}, 'dub');
    expect(screen.getByText('待翻配')).toBeTruthy();
  });
});

describe('视频节点的端口提示', () => {
  it('当前模式不收的端口写清楚它要什么模式', () => {
    // 只标灰的话，用户只会看到「连不上」，不知道差在哪一步。
    renderCard({ mode: 't2v' }, 'video');
    // 参考图 / 参考视频 / 参考音频三个端口都属于全能参考。
    expect(screen.getAllByText('需「全能参考」').length).toBe(3);
    expect(screen.getAllByText('需「首尾帧」').length).toBe(2);
  });

  it('参考图空着时告诉用户可以从出图节点拖', () => {
    renderCard({ mode: 'reference' }, 'video');
    expect(screen.getByText('出图节点或素材')).toBeTruthy();
  });
});
