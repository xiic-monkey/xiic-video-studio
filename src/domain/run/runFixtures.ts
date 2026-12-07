import { emptyStyleGuide } from '../types';
import type { AssetRef, ProviderProfile, RunRecord, StudioProject } from '../types';

export const TEST_PROFILES: ProviderProfile[] = [
  {
    id: 'openai-compatible',
    name: 'OpenAI 兼容中转',
    adapter: 'openai-compatible',
    baseUrl: 'https://relay.example/v1',
    auth: { type: 'bearer', keyRef: 'provider/openai-compatible' },
    enabled: true,
    schemaVersion: 1,
    models: [
      {
        id: 'gpt-5.4-mini',
        displayName: 'GPT-5.4 mini',
        capabilities: [{ capability: 'text.chat', inputTransport: ['dataUrl'], async: false }],
      },
      {
        id: 'gpt-image-2.6-flare',
        displayName: 'GPT Image 2.6 Flare',
        capabilities: [
          {
            capability: 'image.generate',
            inputTransport: ['dataUrl'],
            async: false,
            maxPromptChars: 4000,
            price: { unit: 'image', amount: 0.04, currency: 'CNY' },
          },
          {
            capability: 'image.edit',
            inputTransport: ['dataUrl'],
            async: false,
            maxReferenceImages: 4,
          },
        ],
      },
      {
        id: 'tts-1',
        displayName: 'TTS-1',
        capabilities: [
          { capability: 'audio.tts', inputTransport: ['dataUrl'], async: false, price: { unit: 'character', amount: 0.0002, currency: 'CNY' } },
        ],
      },
    ],
  },
  {
    id: 'minimax-h3',
    name: 'MiniMax H3',
    adapter: 'minimax-h3',
    baseUrl: 'https://api.minimax.example',
    auth: { type: 'bearer', keyRef: 'provider/minimax-h3' },
    enabled: true,
    schemaVersion: 1,
    models: [
      {
        id: 'MiniMax-H3',
        displayName: 'MiniMax H3',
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
            ratios: ['adaptive', '16:9', '9:16', '1:1'],
            resolutions: ['768P', '2K'],
            maxPromptChars: 20480,
            inputTransport: ['publicUrl'],
            async: true,
          },
        ],
        defaults: {
          protocol: 'official',
          submitPath: '/v1/video_generation',
          pollPath: '/v1/query/video_generation?task_id={task_id}',
          fileRetrievePath: '/v1/files/retrieve?file_id={file_id}',
        },
      },
    ],
  },
];

export const TEST_KEYS: Record<string, boolean> = {
  'openai-compatible': true,
  'minimax-h3': true,
};

/**
 * 支持草稿档的视频模型。
 *
 * 只有 Seedance 2.5 有「先出 480p 样片、满意后用样片定稿」的两段式流程，
 * 所以草稿相关的测试都要用这份配置，不能拿别的模型凑。
 */
export const DRAFT_PROFILES: ProviderProfile[] = [
  {
    id: 'bytedance-video',
    name: '火山方舟',
    adapter: 'bytedance-video',
    baseUrl: 'https://ark.cn-beijing.volces.com',
    auth: { type: 'bearer', keyRef: 'provider/bytedance-video' },
    enabled: true,
    schemaVersion: 1,
    models: [
      {
        id: 'doubao-seedance-2-5-260628',
        displayName: 'Seedance 2.5',
        capabilities: [
          {
            capability: 'video.generate',
            modes: ['t2v', 'firstLast', 'reference'],
            durations: { min: 4, max: 30, step: 1 },
            ratios: ['16:9', '9:16'],
            resolutions: ['480p', '720p', '1080p', '4k'],
            maxPromptChars: 2000,
            inputTransport: ['publicUrl'],
            async: true,
            supportsDraft: true,
          },
        ],
      },
    ],
  },
];

export const DRAFT_KEYS: Record<string, boolean> = { 'bytedance-video': true };

/** 画质增强供应商：火山 AI MediaKit。 */
export const UPSCALE_PROFILES: ProviderProfile[] = [
  {
    id: 'volc-mediakit',
    name: '火山 MediaKit',
    adapter: 'custom',
    baseUrl: 'https://mediakit.cn-beijing.volces.com',
    auth: { type: 'bearer', keyRef: 'provider/volc-mediakit' },
    enabled: true,
    schemaVersion: 1,
    models: [
      {
        id: 'volc-enhance-video-standard',
        displayName: '画质增强 标准版',
        capabilities: [
          {
            capability: 'video.upscale',
            inputTransport: ['publicUrl'],
            async: true,
            resolutions: ['720p', '1080p', '2k', '4k'],
          },
        ],
      },
    ],
  },
];

export const UPSCALE_KEYS: Record<string, boolean> = { 'volc-mediakit': true };

/** 视频翻配供应商：火山方舟 Seed Audio 1.5。 */
export const DUB_PROFILES: ProviderProfile[] = [
  {
    id: 'volcengine-ark',
    name: '火山方舟',
    adapter: 'custom',
    baseUrl: 'https://ark.cn-beijing.volces.com',
    auth: { type: 'bearer', keyRef: 'provider/volcengine-ark' },
    enabled: true,
    schemaVersion: 1,
    models: [
      {
        id: 'doubao-seed-audio-1-5-261128',
        displayName: 'Seed Audio 1.5',
        capabilities: [
          {
            capability: 'video.dub',
            inputTransport: ['publicUrl'],
            async: false,
          },
        ],
        protocols: { 'video.dub': 'ark-audio-dub' },
      },
    ],
  },
];

export const DUB_KEYS: Record<string, boolean> = { 'volcengine-ark': true };

export const S3_HOST = { strategy: 's3', publicBaseUrl: 'https://cdn.example' };

export const testProject: StudioProject = {
  schemaVersion: 1,
  id: 'project_test',
  name: '测试项目',
  aspectRatio: '9:16',
  styleGuide: { ...emptyStyleGuide(), visualStyle: '冷色写实', version: 3 },
  createdAt: '2026-10-31T00:00:00.000Z',
  updatedAt: '2026-10-31T00:00:00.000Z',
};

export function assetRef(id: string, kind: AssetRef['kind'], mime = 'text/plain'): AssetRef {
  return {
    id, kind, path: `assets/${id}`, mime, bytes: 12,
    createdAt: '2026-10-31T00:00:00.000Z',
    provenance: { projectId: 'project_test' },
  };
}

export function succeededRun(nodeId: string, assetId: string, cacheKey = 'cache-key'): RunRecord {
  return {
    id: `run_${nodeId}_${assetId}`,
    projectId: 'project_test',
    boardId: 'board_test',
    nodeId,
    action: 'generate',
    cacheKey,
    status: 'succeeded',
    providerId: 'openai-compatible',
    model: 'gpt-image-2.6-flare',
    promptSnapshot: { text: 'x', segments: [], hash: 'h', locked: false },
    params: {},
    inputAssetIds: [],
    outputAssetIds: [assetId],
    selectedAssetId: assetId,
    startedAt: '2026-10-31T00:00:00.000Z',
    finishedAt: '2026-10-31T00:00:05.000Z',
  };
}

export function runningRun(nodeId: string, status: RunRecord['status'] = 'running'): RunRecord {
  return { ...succeededRun(nodeId, 'asset_x'), id: `run_${nodeId}`, status };
}

/** 一次成功的草稿运行：带远端任务 id，定稿要用它换高清版本。 */
export function draftRun(nodeId: string, taskId: string, startedAt = '2026-11-01T00:00:00.000Z'): RunRecord {
  return {
    ...succeededRun(nodeId, 'asset_draft'),
    id: `run_${nodeId}_draft`,
    taskId,
    params: { tier: 'draft' },
    startedAt,
    finishedAt: '2026-11-01T00:00:05.000Z',
  };
}
