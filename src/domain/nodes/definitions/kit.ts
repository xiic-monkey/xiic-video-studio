import type { EdgeRole } from '../../types';
import type { Issue } from '../types';

/** 数据类型的默认连线角色：端口没写 role 时按输出类型兜底。 */
export const DEFAULT_ROLE: Record<string, EdgeRole> = {
  text: 'prompt', script: 'script', beat: 'beat', character: 'character_ref',
  location: 'location_ref', prop: 'prop_ref', image: 'reference_image',
  video: 'reference_video', audio: 'audio', frame: 'reference_image',
  timeline: 'timeline', any: 'reference_image',
};

export const missing = (code: string, message: string): Issue => ({ code, message, severity: 'error' });
