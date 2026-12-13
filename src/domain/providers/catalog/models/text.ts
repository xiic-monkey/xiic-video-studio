import type { CatalogModel } from '../../../types';
import {
  TEXT_PARAMS,
} from '../params';

/** 文本对话（text.chat）。 */
export const TEXT_MODELS: CatalogModel[] = [
  {
    id: 'gpt-6-astra',
    displayName: 'GPT-6 Astra',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1050000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'openai-responses'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'gpt-5.5',
    displayName: 'GPT-5.5',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'openai-responses'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'gpt-5.4-mini',
    displayName: 'GPT-5.4 mini',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 400000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'openai-responses'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'claude-opus-5-5',
    displayName: 'Claude Opus 5.5',
    vendor: 'Anthropic',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'Anthropic', baseUrl: 'https://api.anthropic.com', protocol: 'anthropic-messages', authType: 'header' },
    ],
  },
  {
    id: 'claude-sonnet-5-5',
    displayName: 'Claude Sonnet 5.5',
    vendor: 'Anthropic',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'Anthropic', baseUrl: 'https://api.anthropic.com', protocol: 'anthropic-messages', authType: 'header' },
    ],
  },
  {
    id: 'claude-haiku-5-5',
    displayName: 'Claude Haiku 5.5',
    vendor: 'Anthropic',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'Anthropic', baseUrl: 'https://api.anthropic.com', protocol: 'anthropic-messages', authType: 'header' },
    ],
  },
  {
    id: 'deepseek-v4-pro',
    displayName: 'DeepSeek V4 Pro',
    vendor: 'DeepSeek',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'deepseek-v4-flash',
    displayName: 'DeepSeek V4 Flash',
    vendor: 'DeepSeek',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'mimo-v2.6-pro',
    displayName: 'MiMo V2.6 Pro',
    vendor: '小米 MiMo',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: '小米 MiMo', baseUrl: 'https://api.xiaomimimo.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'mimo-v2.6-flash',
    displayName: 'MiMo V2.6 Flash',
    vendor: '小米 MiMo',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat', 'anthropic-messages'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: '小米 MiMo', baseUrl: 'https://api.xiaomimimo.com', protocol: 'openai-chat' },
    ],
  },
  {
    id: 'qwen4-max',
    displayName: '通义千问 4 Max',
    vendor: '阿里通义千问',
    capabilities: [
      {
        capability: 'text.chat',
        maxPromptChars: 1000000,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['openai-chat'],
      },
    ],
    params: [...TEXT_PARAMS],
    suggestedProviders: [
      { name: '阿里百炼', baseUrl: 'https://dashscope.aliyuncs.com', protocol: 'openai-chat' },
    ],
  },
];
