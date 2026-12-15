import { describe, expect, it } from 'vitest';
import { NODE_GROUPS } from './toolbar';
import { getNodeDefinition } from '../domain/nodes/definitions';

const ALL_NODE_TYPES = [
  'audio', 'audio_source', 'chapter_script', 'character', 'character_profile', 'continuity', 'coverage', 'dub', 'expression', 'group', 'image',
  'image_source', 'inpaint', 'location_profile', 'location_variant', 'note', 'scene', 'scene_cast', 'script', 'shot_breakdown', 'shot_prompt',
  'text', 'text_source', 'turnaround', 'upscale', 'variant', 'video', 'video_source',
];

describe('画布节点分组', () => {
  it('每一组里的节点类型都真的注册了：写错一个类型名工具栏就点不动', () => {
    for (const group of NODE_GROUPS) {
      for (const type of group.types) {
        expect(getNodeDefinition(type), `${group.label}/${type}`).toBeTruthy();
      }
    }
  });

  it('每个节点类型只出现在一个分组里', () => {
    const seen = new Map<string, string>();
    for (const group of NODE_GROUPS) {
      for (const type of group.types) {
        expect(seen.has(type), `${type} 重复出现在 ${seen.get(type)} 与 ${group.label}`).toBe(false);
        seen.set(type, group.label);
      }
    }
  });

  it('注册了的节点类型都进了工具栏：漏一个就是「节点存在但画布上点不出来」', () => {
    const inToolbar = new Set<string>(NODE_GROUPS.flatMap((group) => [...group.types]));
    for (const type of ALL_NODE_TYPES) {
      expect(inToolbar.has(type), `${type} 没进任何工具栏分组`).toBe(true);
    }
  });

  it('视频翻配挂在「成片」分组里', () => {
    const finish = NODE_GROUPS.find((group) => group.id === 'finish');
    expect(finish?.label).toBe('成片');
    expect(finish?.types).toContain('dub');
  });
});
