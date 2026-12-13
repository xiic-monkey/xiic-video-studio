import type { CatalogModel } from '../../../types';
import {
  AUDIO_PARAMS,
  MIMO_AUDIO_PARAMS,
} from '../params';

/** 语音合成（audio.tts）。 */
export const AUDIO_MODELS: CatalogModel[] = [
  {
    id: 'speech-2.8-hd',
    displayName: 'Speech 2.8 HD',
    vendor: 'MiniMax',
    capabilities: [
      {
        capability: 'audio.tts',
        inputTransport: [],
        async: false,
        protocols: ['minimax-tts'],
      },
    ],
    params: [...AUDIO_PARAMS],
    suggestedProviders: [
      { name: 'MiniMax', baseUrl: 'https://api.minimax.io', protocol: 'minimax-tts' },
    ],
  },
  {
    id: 'speech-2.8-turbo',
    displayName: 'Speech 2.8 Turbo',
    vendor: 'MiniMax',
    capabilities: [
      {
        capability: 'audio.tts',
        inputTransport: [],
        async: false,
        protocols: ['minimax-tts'],
      },
    ],
    params: [...AUDIO_PARAMS],
    suggestedProviders: [
      { name: 'MiniMax', baseUrl: 'https://api.minimax.io', protocol: 'minimax-tts' },
    ],
  },
  {
    id: 'mimo-v2.5-tts',
    displayName: 'MiMo V2.5 TTS',
    vendor: '小米 MiMo',
    capabilities: [
      {
        capability: 'audio.tts',
        inputTransport: [],
        async: false,
        protocols: ['mimo-tts'],
      },
    ],
    params: [...MIMO_AUDIO_PARAMS],
    suggestedProviders: [
      { name: '小米 MiMo', baseUrl: 'https://api.xiaomimimo.com', protocol: 'mimo-tts' },
    ],
  },
];
