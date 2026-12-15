import { describe, expect, it } from 'vitest';
import { candidateKind } from './candidate';

const ALL_NODE_TYPES = [
  'audio', 'audio_source', 'chapter_script', 'character', 'character_profile', 'continuity', 'coverage', 'dub', 'expression', 'group', 'image',
  'image_source', 'inpaint', 'location_profile', 'location_variant', 'note', 'scene', 'scene_cast', 'script', 'shot_breakdown', 'shot_prompt',
  'text', 'text_source', 'turnaround', 'upscale', 'variant', 'video', 'video_source',
];

describe('节点产物种类', () => {
  it('maps node types to candidate kinds', () => {
    expect(candidateKind('video')).toBe('video');
    expect(candidateKind('audio')).toBe('audio');
    expect(candidateKind('text')).toBe('text');
    expect(candidateKind('image')).toBe('image');
    expect(candidateKind('note')).toBe('image');
    // 处理已有素材的节点与生成节点同类：产物是视频。
    expect(candidateKind('upscale')).toBe('video');
    expect(candidateKind('dub')).toBe('video');
    // 内容节点：产物是一段文字，查看器按文本展示。
    expect(candidateKind('script')).toBe('text');
    expect(candidateKind('shot_prompt')).toBe('text');
  });

  it('每个节点的产物种类都能定下来（不会出现 undefined）', () => {
    for (const type of ALL_NODE_TYPES) {
      expect(['image', 'video', 'audio', 'text'], type).toContain(candidateKind(type));
    }
  });
});
