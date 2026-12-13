import type { CatalogModel } from '../../../types';
import {
  IMAGE_PARAMS,
  GPT_IMAGE_PARAMS,
  BANANA_PARAMS,
} from '../params';

/** 图像生成与编辑（image.generate / image.edit）。 */
export const IMAGE_MODELS: CatalogModel[] = [
  {
    id: 'gpt-image-2.6-flare',
    displayName: 'GPT Image 2.6 Flare',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'image.generate',
        inputTransport: ['dataUrl', 'multipart'],
        async: false,
        protocols: ['openai-images'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 4,
        supportsMask: true,
        inputTransport: ['dataUrl', 'multipart'],
        async: false,
        protocols: ['openai-images'],
      },
    ],
    params: [...GPT_IMAGE_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-images' },
    ],
  },
  {
    id: 'gpt-image-2.6-sunburst',
    displayName: 'GPT Image 2.6 Sunburst',
    vendor: 'OpenAI',
    capabilities: [
      {
        capability: 'image.generate',
        inputTransport: ['dataUrl', 'multipart'],
        async: false,
        protocols: ['openai-images'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 4,
        supportsMask: true,
        inputTransport: ['dataUrl', 'multipart'],
        async: false,
        protocols: ['openai-images'],
      },
    ],
    params: [...GPT_IMAGE_PARAMS],
    suggestedProviders: [
      { name: 'OpenAI', baseUrl: 'https://api.openai.com', protocol: 'openai-images' },
    ],
  },
  {
    id: 'gemini-nano-banana-2.1',
    displayName: 'Nano Banana 2.1',
    vendor: 'Google Gemini',
    capabilities: [
      {
        capability: 'image.generate',
        maxReferenceImages: 14,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['banana-image'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 14,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['banana-image'],
      },
    ],
    params: [...BANANA_PARAMS],
    suggestedProviders: [
      { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com', protocol: 'banana-image' },
    ],
  },
  {
    id: 'gemini-3-pro-image',
    displayName: 'Nano Banana Pro',
    vendor: 'Google Gemini',
    capabilities: [
      {
        capability: 'image.generate',
        maxReferenceImages: 14,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['banana-image'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 14,
        inputTransport: ['dataUrl'],
        async: false,
        protocols: ['banana-image'],
      },
    ],
    params: [...BANANA_PARAMS],
    suggestedProviders: [
      { name: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com', protocol: 'banana-image' },
    ],
  },
  {
    id: 'qwen-image-3.0',
    displayName: '通义万相 Qwen Image 3.0',
    vendor: '阿里通义万相',
    capabilities: [
      {
        capability: 'image.generate',
        maxReferenceImages: 3,
        inputTransport: ['dataUrl', 'publicUrl'],
        async: true,
        protocols: ['qwen-image'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 3,
        inputTransport: ['dataUrl', 'publicUrl'],
        async: true,
        protocols: ['qwen-image'],
      },
    ],
    params: [...IMAGE_PARAMS],
    suggestedProviders: [
      { name: '阿里百炼', baseUrl: 'https://dashscope.aliyuncs.com', protocol: 'qwen-image' },
    ],
  },
  {
    id: 'qwen-image-3.0-pro',
    displayName: '通义万相 Qwen Image 3.0 Pro',
    vendor: '阿里通义万相',
    capabilities: [
      {
        capability: 'image.generate',
        maxReferenceImages: 3,
        inputTransport: ['dataUrl', 'publicUrl'],
        async: true,
        protocols: ['qwen-image'],
      },
      {
        capability: 'image.edit',
        maxReferenceImages: 3,
        inputTransport: ['dataUrl', 'publicUrl'],
        async: true,
        protocols: ['qwen-image'],
      },
    ],
    params: [...IMAGE_PARAMS],
    suggestedProviders: [
      { name: '阿里百炼', baseUrl: 'https://dashscope.aliyuncs.com', protocol: 'qwen-image' },
    ],
  },
  {
    id: 'doubao-seedream-5-5-261028',
    displayName: 'Seedream 5.5',
    vendor: '字节 即梦',
    capabilities: [
      {
        capability: 'image.generate',
        inputTransport: ['publicUrl'],
        async: false,
        protocols: ['openai-images'],
      },
    ],
    params: [...IMAGE_PARAMS],
    defaults: {
      // 火山方舟的图片接口在 /api/v3 下，不是 /v1。
      submitPath: '/api/v3/images/generations',
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'openai-images' },
    ],
  },
];
