import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  PROTOCOL_IDS,
  TEXT_PROTOCOL_PARAM_MAP,
  capabilityProtocols,
  catalogCapability,
  catalogModel,
  catalogParamOptions,
  catalogParams,
  protocolLabel,
} from './catalog';

const TRANSPORTS = ['dataUrl', 'publicUrl', 'upload', 'multipart'];

describe('model catalog', () => {
  it('has unique model ids', () => {
    const ids = CATALOG.map((model) => model.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('marks GPT Image as the mask-capable edit model', () => {
    expect(catalogCapability('gpt-image-2.6-flare', 'image.edit')?.supportsMask).toBe(true);
    expect(catalogCapability('qwen-image-3.0', 'image.edit')?.supportsMask).toBeUndefined();
  });

  it('gives every capability a non-empty and valid protocol list', () => {
    for (const model of CATALOG) {
      for (const capability of model.capabilities) {
        expect(capability.protocols, `${model.id}/${capability.capability}`).toBeTruthy();
        expect(capability.protocols!.length).toBeGreaterThan(0);
        for (const protocol of capability.protocols!) {
          expect(PROTOCOL_IDS).toContain(protocol);
        }
      }
    }
  });

  it('only uses known input transports', () => {
    for (const model of CATALOG) {
      for (const capability of model.capabilities) {
        expect(Array.isArray(capability.inputTransport)).toBe(true);
        for (const transport of capability.inputTransport) {
          expect(TRANSPORTS).toContain(transport);
        }
      }
    }
  });

  it('declares durations and ratios for video models', () => {
    const videoModels = CATALOG.filter((model) => model.capabilities.some((item) => item.capability === 'video.generate'));
    for (const model of videoModels) {
      const capability = catalogCapability(model.id, 'video.generate')!;
      expect(capability.durations, model.id).toBeTruthy();
      expect(capability.ratios, model.id).toBeTruthy();
      expect(capability.ratios!.length).toBeGreaterThan(0);
    }
  });

  it('lists the built-in video models', () => {
    const ids = CATALOG.filter((model) => model.capabilities.some((item) => item.capability === 'video.generate')).map((model) => model.id);
    expect(ids).toContain('MiniMax-H3');
    expect(ids).toContain('doubao-seedance-2-5-260628');
    expect(ids).toContain('doubao-seedance-2-5-flash-261115');
    expect(ids).toContain('doubao-seedance-2-0-260128');
    expect(ids).toContain('doubao-seedance-2-0-fast-260128');
    expect(ids).toContain('doubao-seedance-2-0-mini-260615');
    expect(ids).toContain('magi-2');
  });

  it('declares the MAGI-2 limits and the ark compatible protocol', () => {
    const capability = catalogCapability('magi-2', 'video.generate')!;
    expect(capability.protocols).toContain('magi-video');
    expect(capability.durations).toEqual({ min: 4, max: 30, step: 1 });
    // 只有 1080p 一档。
    expect(capability.resolutions).toEqual(['1080p']);
    // MAGI-2 没有 adaptive 这一档：照抄 Seedance 的比例列表会被接口拒掉。
    expect(capability.ratios).not.toContain('adaptive');
    expect(capability.ratios).toContain('16:9');
    expect(capability.supportsNativeAudio).toBe(true);
    expect(capability.maxReferenceImages).toBe(10);
    expect(capability.maxReferenceVideos).toBe(5);
    expect(capability.maxReferenceAudios).toBe(5);
    expect(catalogModel('magi-2')?.defaults?.submitPath)
      .toBe('/compatible/ark/api/v3/contents/generations/tasks');
  });

  it('splits the relay models by input mode', () => {
    // 中转侧靠模型 id 区分模式：文生 / 图生 / 全能参考各一个。
    expect(catalogCapability('magi-2-text-to-video', 'video.generate')?.modes).toEqual(['t2v']);
    expect(catalogCapability('magi-2-image-to-video', 'video.generate')?.modes).toEqual(['firstLast']);
    expect(catalogCapability('magi-2-reference-to-video', 'video.generate')?.modes).toEqual(['reference']);
    for (const id of ['magi-2-text-to-video', 'magi-2-image-to-video', 'magi-2-reference-to-video']) {
      expect(catalogCapability(id, 'video.generate')?.protocols).toContain('magi-relay-video');
    }
    expect(catalogModel('magi-2-text-to-video')?.defaults?.submitPath).toBe('/v1/videos/generations');
  });

  it('offers MAGI-2 its own params', () => {
    const keys = catalogParams('magi-2', 'video.generate').map((param) => param.key);
    expect(keys).toEqual(['duration', 'resolution', 'aspectRatio', 'generateAudio']);
    // 没有任务类型参数：MAGI-2 不支持视频编辑 / 延长。
    expect(keys).not.toContain('taskType');
    const ratios = catalogParamOptions('magi-2', 'video.generate', 'aspectRatio')?.map((item) => item.value);
    expect(ratios).not.toContain('adaptive');
  });

  it('returns the video params of MiniMax H3', () => {
    const keys = catalogParams('MiniMax-H3', 'video.generate').map((param) => param.key);
    expect(keys).toEqual(['duration', 'resolution', 'aspectRatio', 'generateAudio']);
  });

  it('exposes openai-chat for gpt-5.4-mini text chat', () => {
    const capability = catalogCapability('gpt-5.4-mini', 'text.chat')!;
    expect(capability.protocols).toContain('openai-chat');
    expect(capabilityProtocols('gpt-5.4-mini', 'text.chat')).toContain('openai-chat');
  });

  it('labels every protocol in Chinese', () => {
    for (const protocol of PROTOCOL_IDS) {
      const label = protocolLabel(protocol);
      expect(label.length, protocol).toBeGreaterThan(0);
      expect(label, protocol).not.toBe(protocol);
    }
  });

  it('declares the ark image submit path for seedream', () => {
    // 火山方舟的图片接口在 /api/v3 下，不是 /v1。
    expect(catalogModel('doubao-seedream-5-5-261028')?.defaults?.submitPath).toBe('/api/v3/images/generations');
  });

  it('maps the params each text protocol can read', () => {
    expect(TEXT_PROTOCOL_PARAM_MAP['openai-chat']).toEqual(['temperature', 'maxTokens']);
    expect(TEXT_PROTOCOL_PARAM_MAP['anthropic-messages']).toEqual(['temperature', 'maxTokens']);
  });

  it('exposes the catalog param options and defaults', () => {
    const options = catalogParamOptions('doubao-seedance-2-5-260628', 'video.generate', 'resolution');
    expect(options?.map((option) => option.value)).toEqual(['480p', '720p', '1080p', '4k']);
    // 没有选项的参数返回 undefined。
    expect(catalogParamOptions('gpt-5.4-mini', 'text.chat', 'temperature')).toBeUndefined();
  });

  it('marks seedance 2.5 as a full multimodal model', () => {
    const capability = catalogCapability('doubao-seedance-2-5-260628', 'video.generate')!;
    expect(capability.supportsNativeAudio).toBe(true);
    expect(capability.maxReferenceImages).toBe(30);
    expect(capability.maxReferenceVideos).toBe(10);
    expect(capability.maxReferenceAudios).toBe(10);
    // 2.0 的参考素材上限更低。
    const older = catalogCapability('doubao-seedance-2-0-260128', 'video.generate')!;
    expect(older.maxReferenceImages).toBe(9);
    expect(older.maxReferenceVideos).toBe(3);
    expect(older.maxReferenceAudios).toBe(3);
    expect(catalogCapability('MiniMax-H3', 'video.generate')?.supportsNativeAudio).toBe(true);
  });

  it('declares the cheaper Seedance tiers with their own limits', () => {
    // 2.5-flash：2.5 系列同能力，但只有 480p/720p，参考素材上限减半，没有样片模式。
    const flash = catalogCapability('doubao-seedance-2-5-flash-261115', 'video.generate')!;
    expect(flash.durations).toEqual({ min: 4, max: 30, step: 1 });
    expect(flash.resolutions).toEqual(['480p', '720p']);
    expect(flash.maxReferenceImages).toBe(10);
    expect(flash.maxReferenceVideos).toBe(5);
    expect(flash.maxReferenceAudios).toBe(5);
    expect(flash.supportsDraft).toBe(false);
    expect(flash.supportsNativeAudio).toBe(true);
    expect(flash.protocols).toEqual(['seedance-video']);
    // 2.5 系列才有的两件事：可指定任务类型、允许只传参考音频。
    expect(catalogModel('doubao-seedance-2-5-flash-261115')?.defaults?.seedance)
      .toEqual({ taskType: true, audioOnly: true });

    for (const id of ['doubao-seedance-2-0-fast-260128', 'doubao-seedance-2-0-mini-260615']) {
      const capability = catalogCapability(id, 'video.generate')!;
      expect(capability.durations, id).toEqual({ min: 4, max: 15, step: 1 });
      expect(capability.resolutions, id).toEqual(['480p', '720p']);
      expect(capability.maxReferenceImages, id).toBe(9);
      expect(capability.maxReferenceVideos, id).toBe(3);
      expect(capability.maxReferenceAudios, id).toBe(3);
      expect(capability.supportsDraft, id).toBe(false);
      expect(capability.protocols, id).toEqual(['seedance-video']);
      // 2.0 系列没有 omni_reference_task_type，也不允许只传音频。
      expect(catalogModel(id)?.defaults?.seedance, id).toEqual({ taskType: false, audioOnly: false });
    }
  });

  it('hides the task type option on the Seedance tiers without omni_reference_task_type', () => {
    const keys = (id: string) => catalogParams(id, 'video.generate').map((param) => param.key);
    // 2.5 系列有：可以显式指定编辑 / 延长。
    expect(keys('doubao-seedance-2-5-260628')).toContain('taskType');
    expect(keys('doubao-seedance-2-5-flash-261115')).toContain('taskType');
    // 2.0 系列没有：表单里出这个选项，用户选了只会拿到接口报错。
    expect(keys('doubao-seedance-2-0-260128')).not.toContain('taskType');
    expect(keys('doubao-seedance-2-0-fast-260128')).not.toContain('taskType');
    expect(keys('doubao-seedance-2-0-mini-260615')).not.toContain('taskType');
  });

  it('keeps the Seedance duration and resolution options inside each model limit', () => {
    const duration = (id: string) => catalogParams(id, 'video.generate')
      .find((param) => param.key === 'duration');
    expect(duration('doubao-seedance-2-5-260628')?.max).toBe(30);
    expect(duration('doubao-seedance-2-5-flash-261115')?.max).toBe(30);
    // 2.0 系列只有 15 秒。
    expect(duration('doubao-seedance-2-0-260128')?.max).toBe(15);
    expect(duration('doubao-seedance-2-0-fast-260128')?.max).toBe(15);
    expect(duration('doubao-seedance-2-0-mini-260615')?.max).toBe(15);
    expect(catalogParamOptions('doubao-seedance-2-0-fast-260128', 'video.generate', 'resolution')
      ?.map((option) => option.value)).toEqual(['480p', '720p']);
    expect(catalogParamOptions('doubao-seedance-2-5-flash-261115', 'video.generate', 'resolution')
      ?.map((option) => option.value)).toEqual(['480p', '720p']);
  });

  it('declares Seed Audio 1.5 as a synchronous dubbing model', () => {
    const capability = catalogCapability('doubao-seed-audio-1-5-261128', 'video.dub')!;
    expect(capability.protocols).toEqual(['ark-audio-dub']);
    // 同步接口：跑一次直接回成品，不建异步任务。
    expect(capability.async).toBe(false);
    // 上游只收公网视频地址。
    expect(capability.inputTransport).toEqual(['publicUrl']);
    expect(catalogModel('doubao-seed-audio-1-5-261128')?.defaults?.submitPath)
      .toBe('/api/v3/contents/generations');
  });

  it('offers the dubbing params: target language and dialogue enhancement', () => {
    const keys = catalogParams('doubao-seed-audio-1-5-261128', 'video.dub').map((param) => param.key);
    expect(keys).toEqual(['targetLanguage', 'dialogueEnhancement']);
    const languages = catalogParamOptions('doubao-seed-audio-1-5-261128', 'video.dub', 'targetLanguage')
      ?.map((option) => option.value);
    expect(languages).toHaveLength(30);
    // 带地区后缀的语言代码大小写是接口认的，不能写成小写。
    expect(languages).toContain('pt-BR');
    expect(languages).toContain('es-ES');
  });
});
