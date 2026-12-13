import type { ProtocolId } from '../../types';

/** 全部内置协议：目录自检与协议标签以这份清单为准。 */
export const PROTOCOL_IDS: ProtocolId[] = [
  'openai-chat', 'openai-responses', 'anthropic-messages',
  'openai-images', 'qwen-image', 'banana-image',
  'openai-audio', 'minimax-tts', 'mimo-tts',
  'minimax-video', 'seedance-video',
  'magi-video', 'magi-relay-video',
  'volc-enhance-video',
  'ark-audio-dub',
];

const PROTOCOL_LABELS: Record<ProtocolId, string> = {
  'openai-chat': 'OpenAI Chat',
  'openai-responses': 'OpenAI Responses',
  'anthropic-messages': 'Anthropic Messages',
  'openai-images': 'OpenAI 图片',
  'qwen-image': '通义万相图片',
  'banana-image': 'Nano Banana 图片',
  'openai-audio': 'OpenAI 音频',
  'minimax-tts': 'MiniMax 语音合成',
  'mimo-tts': 'MiMo 语音合成',
  'minimax-video': 'MiniMax 视频',
  'seedance-video': 'Seedance 视频',
  'magi-video': 'MAGI-2 视频（Ark 兼容）',
  'magi-relay-video': 'MAGI-2 视频（中转）',
  'volc-enhance-video': '火山画质增强',
  'ark-audio-dub': 'Seed Audio 视频翻配',
};

/** 协议的中文标签。 */
export function protocolLabel(protocol: ProtocolId): string {
  return PROTOCOL_LABELS[protocol] ?? protocol;
}
