import type { CatalogModel, ModelCapability, ParamDef, ProtocolId } from '../../types';
import {
  AUDIO_PARAMS, DUB_PARAMS, IMAGE_PARAMS, TEXT_PARAMS, UPSCALE_PARAMS, VIDEO_PARAMS,
} from './params';
import { CATALOG } from './models';

export { PROTOCOL_IDS, protocolLabel } from './protocols';
export { DUB_ENHANCEMENT_OPTIONS, DUB_TARGET_LANGUAGES, TEXT_PROTOCOL_PARAM_MAP } from './params';
export { CATALOG } from './models';

/** 按 id 取目录条目。 */
export function catalogModel(id: string): CatalogModel | undefined {
  return CATALOG.find((model) => model.id === id);
}

/** 取某个模型在某能力下的能力描述。 */
export function catalogCapability(id: string, capability: string): ModelCapability | undefined {
  return catalogModel(id)?.capabilities.find((item) => item.capability === capability);
}

/** 支持某能力的全部模型，按展示名排序。 */
export function catalogModelsFor(capability: string): CatalogModel[] {
  return CATALOG
    .filter((model) => model.capabilities.some((item) => item.capability === capability))
    .slice()
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** 按能力给出的通用参数，目录里没写参数时兜底。 */
function genericParams(capability: string): ParamDef[] {
  switch (capability) {
    case 'text.chat':
      return [...TEXT_PARAMS];
    case 'image.generate':
    case 'image.edit':
      return [...IMAGE_PARAMS];
    case 'video.generate':
      return [...VIDEO_PARAMS];
    case 'video.upscale':
      return [...UPSCALE_PARAMS];
    case 'video.dub':
      return [...DUB_PARAMS];
    case 'audio.tts':
      return [...AUDIO_PARAMS];
    default:
      return [];
  }
}

/** 某模型在某能力下的参数定义：目录参数优先，否则用通用参数。 */
export function catalogParams(id: string, capability: string): ParamDef[] {
  const model = catalogModel(id);
  if (model?.params) return model.params;
  return genericParams(capability);
}

/** 某模型在某能力下支持的协议。 */
export function capabilityProtocols(id: string, capability: string): ProtocolId[] {
  return catalogCapability(id, capability)?.protocols ?? [];
}

/** 目录参数里某个键的可选值（没有选项时返回 undefined）。 */
export function catalogParamOptions(
  id: string,
  capability: string,
  key: string,
): Array<{ label: string; value: string }> | undefined {
  return catalogParams(id, capability).find((param) => param.key === key)?.options;
}
