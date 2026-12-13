import type { CatalogModel } from '../../../types';
import {
  RATIO_OPTIONS,
  SEEDANCE_RATIOS,
  SEEDANCE_RESOLUTIONS_LOW,
  SEEDANCE_RESOLUTIONS_FULL,
  resolutionValues,
  seedanceParams,
  MAGI_RATIOS,
  MAGI_PARAMS,
  DUB_PARAMS,
} from '../params';

/** 视频生成与翻配（video.generate / video.dub）。 */
export const VIDEO_MODELS: CatalogModel[] = [
  {
    id: 'MiniMax-H3',
    displayName: 'MiniMax H3',
    vendor: 'MiniMax',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        maxReferenceImages: 9,
        maxReferenceVideos: 3,
        maxReferenceAudios: 3,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 5, max: 15, step: 1 },
        ratios: ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
        resolutions: ['768P', '2K'],
        maxPromptChars: 20480,
        inputTransport: ['publicUrl'],
        async: true,
        concurrency: 2,
        protocols: ['minimax-video'],
      },
    ],
    params: [
      { key: 'duration', label: '时长（秒）', type: 'number', min: 5, max: 15, step: 1, default: 6 },
      {
        key: 'resolution', label: '分辨率', type: 'select',
        options: [
          { label: '768P', value: '768P' },
          { label: '2K', value: '2K' },
        ],
        default: '768P',
      },
      {
        key: 'aspectRatio', label: '画面比例', type: 'select',
        options: RATIO_OPTIONS(['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16']),
        default: '16:9',
      },
      { key: 'generateAudio', label: '生成原生音频', type: 'toggle', default: true },
    ],
    defaults: {
      submitPath: '/v1/video_generation',
      pollPath: '/v1/query/video_generation?task_id={task_id}',
      fileRetrievePath: '/v1/files/retrieve?file_id={file_id}',
    },
    suggestedProviders: [
      { name: 'MiniMax', baseUrl: 'https://api.minimax.io', protocol: 'minimax-video' },
    ],
  },
  {
    id: 'doubao-seedance-2-5-260628',
    displayName: 'Seedance 2.5',
    vendor: '火山方舟',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        // Seedance 2.5 系列：参考图 0–30 张、参考视频 0–10 个、参考音频 0–10 段。
        maxReferenceImages: 30,
        maxReferenceVideos: 10,
        maxReferenceAudios: 10,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: SEEDANCE_RATIOS,
        resolutions: resolutionValues(SEEDANCE_RESOLUTIONS_FULL),
        maxPromptChars: 2000,
        inputTransport: ['publicUrl'],
        async: true,
        // 草稿档：先出 480p 样片，满意后用样片任务 id 换 1080p/4k 定稿。
        // 2.0 没有这个两段式流程。
        supportsDraft: true,
        protocols: ['seedance-video'],
      },
    ],
    params: seedanceParams({
      durationMax: 30,
      resolutions: SEEDANCE_RESOLUTIONS_FULL,
      withTaskType: true,
    }),
    defaults: {
      submitPath: '/api/v3/contents/generations/tasks',
      pollPath: '/api/v3/contents/generations/tasks/{task_id}',
      seedance: {
        // 2.5 起支持 omni_reference_task_type，也允许只传音频。
        taskType: true,
        audioOnly: true,
      },
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'seedance-video' },
    ],
  },
  {
    // Seedance 2.5-flash：2.5 系列的便宜档，能力与 2.5 同族但更受限——
    // 只有 480p/720p、参考素材上限减半，且没有样片（草稿）模式。
    id: 'doubao-seedance-2-5-flash-261115',
    displayName: 'Seedance 2.5-flash',
    vendor: '火山方舟',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        // 2.5-flash：参考图 0–10 张、参考视频 0–5 个、参考音频 0–5 段。
        maxReferenceImages: 10,
        maxReferenceVideos: 5,
        maxReferenceAudios: 5,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: SEEDANCE_RATIOS,
        resolutions: resolutionValues(SEEDANCE_RESOLUTIONS_LOW),
        maxPromptChars: 2000,
        inputTransport: ['publicUrl'],
        async: true,
        // 样片模式只有 Seedance 2.5 有，2.5-flash 不支持。
        supportsDraft: false,
        protocols: ['seedance-video'],
      },
    ],
    params: seedanceParams({
      durationMax: 30,
      resolutions: SEEDANCE_RESOLUTIONS_LOW,
      withTaskType: true,
    }),
    defaults: {
      submitPath: '/api/v3/contents/generations/tasks',
      pollPath: '/api/v3/contents/generations/tasks/{task_id}',
      seedance: {
        // 同属 2.5 系列：支持 omni_reference_task_type，也允许只传音频。
        taskType: true,
        audioOnly: true,
      },
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'seedance-video' },
    ],
  },
  {
    id: 'doubao-seedance-2-0-260128',
    displayName: 'Seedance 2.0',
    vendor: '火山方舟',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        // Seedance 2.0 系列：参考图 0–9 张、参考视频 0–3 个、参考音频 0–3 段。
        maxReferenceImages: 9,
        maxReferenceVideos: 3,
        maxReferenceAudios: 3,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 15, step: 1 },
        ratios: SEEDANCE_RATIOS,
        resolutions: resolutionValues(SEEDANCE_RESOLUTIONS_FULL),
        maxPromptChars: 2000,
        inputTransport: ['publicUrl'],
        async: true,
        // 2.0 没有草稿档：先出样片再定稿这套流程是 2.5 才有的。
        supportsDraft: false,
        protocols: ['seedance-video'],
      },
    ],
    params: seedanceParams({
      durationMax: 15,
      resolutions: SEEDANCE_RESOLUTIONS_FULL,
      // 2.0 系列的接口没有 omni_reference_task_type，出这个选项只会报错。
      withTaskType: false,
    }),
    defaults: {
      submitPath: '/api/v3/contents/generations/tasks',
      pollPath: '/api/v3/contents/generations/tasks/{task_id}',
      seedance: {
        // 2.0 没有 omni_reference_task_type，也不允许只传音频。
        taskType: false,
        audioOnly: false,
      },
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'seedance-video' },
    ],
  },
  {
    // Seedance 2.0-fast：2.0 系列的快档，比 2.0 便宜，时长上限一样，
    // 但只有 480p/720p 两档分辨率。
    id: 'doubao-seedance-2-0-fast-260128',
    displayName: 'Seedance 2.0-fast',
    vendor: '火山方舟',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        // 与 2.0 同规格：参考图 0–9 张、参考视频 0–3 个、参考音频 0–3 段。
        maxReferenceImages: 9,
        maxReferenceVideos: 3,
        maxReferenceAudios: 3,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 15, step: 1 },
        ratios: SEEDANCE_RATIOS,
        resolutions: resolutionValues(SEEDANCE_RESOLUTIONS_LOW),
        maxPromptChars: 2000,
        inputTransport: ['publicUrl'],
        async: true,
        supportsDraft: false,
        protocols: ['seedance-video'],
      },
    ],
    params: seedanceParams({
      durationMax: 15,
      resolutions: SEEDANCE_RESOLUTIONS_LOW,
      withTaskType: false,
    }),
    defaults: {
      submitPath: '/api/v3/contents/generations/tasks',
      pollPath: '/api/v3/contents/generations/tasks/{task_id}',
      seedance: {
        // 2.0 系列同规格：没有 omni_reference_task_type，也不允许只传音频。
        taskType: false,
        audioOnly: false,
      },
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'seedance-video' },
    ],
  },
  {
    // Seedance 2.0-mini：2.0 系列最便宜的档，能力与 2.0-fast 一致。
    id: 'doubao-seedance-2-0-mini-260615',
    displayName: 'Seedance 2.0-mini',
    vendor: '火山方舟',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        maxReferenceImages: 9,
        maxReferenceVideos: 3,
        maxReferenceAudios: 3,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 15, step: 1 },
        ratios: SEEDANCE_RATIOS,
        resolutions: resolutionValues(SEEDANCE_RESOLUTIONS_LOW),
        maxPromptChars: 2000,
        inputTransport: ['publicUrl'],
        async: true,
        supportsDraft: false,
        protocols: ['seedance-video'],
      },
    ],
    params: seedanceParams({
      durationMax: 15,
      resolutions: SEEDANCE_RESOLUTIONS_LOW,
      withTaskType: false,
    }),
    defaults: {
      submitPath: '/api/v3/contents/generations/tasks',
      pollPath: '/api/v3/contents/generations/tasks/{task_id}',
      seedance: {
        taskType: false,
        audioOnly: false,
      },
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'seedance-video' },
    ],
  },
  {
    // Seed Audio 1.5 的视频翻配：把一条已有视频重新配音。
    // 接口是同步的（POST 一次直接回成品），不走任务队列。
    id: 'doubao-seed-audio-1-5-261128',
    displayName: 'Seed Audio 1.5',
    vendor: '火山方舟',
    capabilities: [
      {
        capability: 'video.dub',
        // 上游只接受公网可访问的视频地址（或 TOS URI），本地素材要先传上素材桶。
        inputTransport: ['publicUrl'],
        async: false,
        protocols: ['ark-audio-dub'],
      },
    ],
    params: [...DUB_PARAMS],
    defaults: {
      submitPath: '/api/v3/contents/generations',
    },
    suggestedProviders: [
      { name: '火山方舟', baseUrl: 'https://ark.cn-beijing.volces.com', protocol: 'ark-audio-dub' },
    ],
  },
  {
    // MAGI-2 官方版：走方舟 Ark 兼容端点，一个模型覆盖三种输入模式，
    // 首尾帧 / 全能参考靠 content 里的 role 区分。
    id: 'magi-2',
    displayName: 'MAGI-2',
    vendor: 'Sand.ai',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v', 'firstLast', 'reference'],
        // 单次请求最多 20 份参考素材：10 张图、5 段视频、5 段音频。
        maxReferenceImages: 10,
        maxReferenceVideos: 5,
        maxReferenceAudios: 5,
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: [...MAGI_RATIOS],
        resolutions: ['1080p'],
        maxPromptChars: 15000,
        inputTransport: ['publicUrl'],
        async: true,
        protocols: ['magi-video'],
      },
    ],
    params: [...MAGI_PARAMS],
    defaults: {
      submitPath: '/compatible/ark/api/v3/contents/generations/tasks',
      pollPath: '/compatible/ark/api/v3/contents/generations/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: 'Sand.ai', baseUrl: 'https://api.sand.ai', protocol: 'magi-video' },
    ],
  },
  {
    // 中转版文生视频：只接受提示词，不接受任何素材。
    id: 'magi-2-text-to-video',
    displayName: 'MAGI-2 文生视频',
    vendor: 'MAGI-2 中转',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['t2v'],
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: [...MAGI_RATIOS],
        resolutions: ['1080p'],
        maxPromptChars: 15000,
        inputTransport: ['publicUrl'],
        async: true,
        protocols: ['magi-relay-video'],
      },
    ],
    params: [...MAGI_PARAMS],
    defaults: {
      submitPath: '/v1/videos/generations',
      pollPath: '/v1/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: 'MAGI-2 中转', baseUrl: 'https://api.seedrouter.ai', protocol: 'magi-relay-video' },
    ],
  },
  {
    // 中转版图生视频：首帧 / 首尾帧，最多 2 张图。
    id: 'magi-2-image-to-video',
    displayName: 'MAGI-2 图生视频',
    vendor: 'MAGI-2 中转',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['firstLast'],
        supportsFirstFrame: true,
        supportsLastFrame: true,
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: [...MAGI_RATIOS],
        resolutions: ['1080p'],
        maxPromptChars: 15000,
        inputTransport: ['publicUrl'],
        async: true,
        protocols: ['magi-relay-video'],
      },
    ],
    params: [...MAGI_PARAMS],
    defaults: {
      submitPath: '/v1/videos/generations',
      pollPath: '/v1/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: 'MAGI-2 中转', baseUrl: 'https://api.seedrouter.ai', protocol: 'magi-relay-video' },
    ],
  },
  {
    // 中转版全能参考：图 / 视频 / 音频三类素材。
    id: 'magi-2-reference-to-video',
    displayName: 'MAGI-2 全能参考',
    vendor: 'MAGI-2 中转',
    capabilities: [
      {
        capability: 'video.generate',
        modes: ['reference'],
        maxReferenceImages: 10,
        maxReferenceVideos: 5,
        maxReferenceAudios: 5,
        supportsNativeAudio: true,
        durations: { min: 4, max: 30, step: 1 },
        ratios: [...MAGI_RATIOS],
        resolutions: ['1080p'],
        maxPromptChars: 15000,
        inputTransport: ['publicUrl'],
        async: true,
        protocols: ['magi-relay-video'],
      },
    ],
    params: [...MAGI_PARAMS],
    defaults: {
      submitPath: '/v1/videos/generations',
      pollPath: '/v1/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: 'MAGI-2 中转', baseUrl: 'https://api.seedrouter.ai', protocol: 'magi-relay-video' },
    ],
  },
];
