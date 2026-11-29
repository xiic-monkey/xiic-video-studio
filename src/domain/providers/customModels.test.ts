import { describe, expect, it } from 'vitest';
import {
  customCapabilityOption,
  customModelBinding,
  guessCapabilityOfModel,
  guessModelBinding,
  guessProtocolFor,
  protocolOptionsFor,
} from './customModels';

describe('自定义模型', () => {
  it('按能力声明路由依据：能力 + 协议都写进绑定', () => {
    const binding = customModelBinding('my-tuned-llm', ['text.chat'], 'openai-chat');
    expect(binding.id).toBe('my-tuned-llm');
    expect(binding.capabilities[0].capability).toBe('text.chat');
    expect(binding.protocols?.['text.chat']).toBe('openai-chat');
    expect(binding.capabilities[0].inputTransport.length).toBeGreaterThan(0);
  });

  it('能力换了，协议跟着换', () => {
    const binding = customModelBinding('m', ['image.generate'], 'qwen-image');
    expect(binding.capabilities[0].capability).toBe('image.generate');
    expect(binding.protocols?.['image.generate']).toBe('qwen-image');
    expect(customCapabilityOption('image.generate')?.protocols).toContain('qwen-image');
  });

  it('可以同时声明多个能力：生图和图片编辑共用一套协议', () => {
    const binding = customModelBinding('gpt-image-2.6', ['image.generate', 'image.edit'], 'openai-images');
    expect(binding.capabilities.map((item) => item.capability))
      .toEqual(['image.generate', 'image.edit']);
    expect(binding.protocols?.['image.generate']).toBe('openai-images');
    expect(binding.protocols?.['image.edit']).toBe('openai-images');
  });

  it('所选协议不适用于某能力时，该能力退到自己的默认协议', () => {
    const binding = customModelBinding('m', ['text.chat', 'image.generate'], 'openai-chat');
    expect(binding.protocols?.['text.chat']).toBe('openai-chat');
    expect(binding.protocols?.['image.generate']).toBe('openai-images');
  });

  it('协议选项：目录里的模型用目录，自定义模型用绑定声明', () => {
    const catalogBinding = customModelBinding('gpt-6-astra', ['text.chat'], 'openai-chat');
    // 目录里有这个模型时，选项来自目录而不是绑定。
    expect(protocolOptionsFor(catalogBinding, 'text.chat')).toContain('openai-responses');

    const custom = customModelBinding('my-tuned-llm', ['text.chat'], 'anthropic-messages');
    expect(protocolOptionsFor(custom, 'text.chat')).toEqual(['anthropic-messages']);
  });

  it('绑定没声明协议时退到该能力的通用协议', () => {
    const binding = { id: 'x', displayName: 'x', capabilities: [] };
    expect(protocolOptionsFor(binding, 'video.generate')).toContain('minimax-video');
  });
});

describe('从模型 id 猜能力', () => {
  it('语音、视频、图片各自落到对应能力', () => {
    expect(guessCapabilityOfModel('speech-2.8-hd')).toBe('audio.tts');
    expect(guessCapabilityOfModel('TTS-1-HD')).toBe('audio.tts');
    expect(guessCapabilityOfModel('seedance-2-5')).toBe('video.generate');
    expect(guessCapabilityOfModel('wan2.1-t2v-preview')).toBe('video.generate');
    expect(guessCapabilityOfModel('magi-2')).toBe('video.generate');
    expect(guessCapabilityOfModel('magi-2-image-to-video')).toBe('video.generate');
    expect(guessCapabilityOfModel('gpt-image-2.6-flare')).toBe('image.generate');
    expect(guessCapabilityOfModel('FLUX.1-dev')).toBe('image.generate');
  });

  it('认不出来的按文本对话处理', () => {
    expect(guessCapabilityOfModel('glm-4.6')).toBe('text.chat');
    expect(guessCapabilityOfModel('kimi-k2-turbo-preview')).toBe('text.chat');
  });
});

describe('按供应商家族选协议', () => {
  it('图片有 OpenAI / 通义 / Gemini 三套', () => {
    expect(guessProtocolFor('image.generate', 'openai')).toBe('openai-images');
    expect(guessProtocolFor('image.generate', 'qwen')).toBe('qwen-image');
    expect(guessProtocolFor('image.generate', 'gemini')).toBe('banana-image');
  });

  it('视频有 MiniMax、火山、MAGI-2 三套，判断不了就不给协议', () => {
    expect(guessProtocolFor('video.generate', 'minimax')).toBe('minimax-video');
    expect(guessProtocolFor('video.generate', 'seedance')).toBe('seedance-video');
    expect(guessProtocolFor('video.generate', 'magi')).toBe('magi-video');
    expect(guessProtocolFor('video.generate', 'magi-relay')).toBe('magi-relay-video');
    expect(guessProtocolFor('video.generate', 'openai')).toBeUndefined();
  });

  it('语音按家族区分', () => {
    expect(guessProtocolFor('audio.tts', 'minimax')).toBe('minimax-tts');
    expect(guessProtocolFor('audio.tts', 'mimo')).toBe('mimo-tts');
    expect(guessProtocolFor('audio.tts', 'openai')).toBe('openai-audio');
  });
});

describe('猜绑定', () => {
  it('能猜出来就给出完整绑定', () => {
    const binding = guessModelBinding('glm-4.6', 'openai');
    expect(binding?.capabilities[0].capability).toBe('text.chat');
    expect(binding?.protocols?.['text.chat']).toBe('openai-chat');
  });

  it('猜不出协议就不绑：绑错协议一调用就失败', () => {
    expect(guessModelBinding('some-random-video-model', 'openai')).toBeUndefined();
  });

  it('展示名用接口给的', () => {
    const binding = guessModelBinding('glm-4.6', 'openai', '智谱 GLM 4.6');
    expect(binding?.displayName).toBe('智谱 GLM 4.6');
  });
});
