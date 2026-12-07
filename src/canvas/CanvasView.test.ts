import { describe, expect, it } from 'vitest';
import { NODE_GROUPS } from './CanvasView';
import { getNodeDefinition } from '../domain/nodes/definitions';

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

  it('视频翻配挂在「成片」分组里', () => {
    const finish = NODE_GROUPS.find((group) => group.id === 'finish');
    expect(finish?.label).toBe('成片');
    expect(finish?.types).toContain('dub');
  });
});
