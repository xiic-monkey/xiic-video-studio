/**
 * 节点类型分组。
 *
 * 二十来种节点平铺在一条工具栏上，1080px 窗口下必然拥挤。
 * 按「生成 / 成片 / 角色 / 镜头 / 素材 / 辅助」分组后，工具栏只剩六个入口。
 */
export const NODE_GROUPS = [
  { id: 'generate', label: '生成', types: ['text', 'image', 'video', 'audio', 'script', 'chapter_script'] },
  { id: 'finish', label: '成片', types: ['upscale', 'dub'] },
  { id: 'character', label: '角色', types: ['character', 'character_profile', 'expression', 'variant', 'turnaround'] },
  { id: 'scene', label: '场景', types: ['location_profile', 'location_variant', 'scene', 'coverage', 'scene_cast'] },
  { id: 'shot', label: '镜头', types: ['shot_breakdown', 'shot_prompt', 'continuity', 'inpaint'] },
  { id: 'source', label: '素材', types: ['image_source', 'video_source', 'audio_source', 'text_source'] },
  { id: 'assist', label: '辅助', types: ['note', 'group'] },
] as const;

/**
 * 文件扩展名 → 素材类型。
 *
 * 口径与后端 `kind_for_path` 一致：后端不认的格式就别往里导，
 * 否则会出现「文件拖进来了但导入失败」的白跑一趟。
 */
const FILE_KIND: Record<string, 'image' | 'video' | 'audio'> = {
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image',
  mp4: 'video', mov: 'video',
  wav: 'audio', mp3: 'audio', m4a: 'audio',
};

export function kindOfFile(path: string): 'image' | 'video' | 'audio' | undefined {
  const extension = path.split('.').pop()?.toLowerCase() ?? '';
  return FILE_KIND[extension];
}
