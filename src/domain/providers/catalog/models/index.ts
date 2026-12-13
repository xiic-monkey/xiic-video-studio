import type { CatalogModel } from '../../../types';
import { TEXT_MODELS } from './text';
import { IMAGE_MODELS } from './image';
import { VIDEO_MODELS } from './video';
import { AUDIO_MODELS } from './audio';
import { TOOLS_MODELS } from './tools';

/** 内置模型目录：按能力族拆在 models/ 下，这里按原顺序拼回一张表。 */
export const CATALOG: CatalogModel[] = [
  ...TEXT_MODELS,
  ...IMAGE_MODELS,
  ...VIDEO_MODELS,
  ...AUDIO_MODELS,
  ...TOOLS_MODELS,
];
