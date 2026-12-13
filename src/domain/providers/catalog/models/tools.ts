import type { CatalogModel } from '../../../types';
import {
  UPSCALE_PARAMS,
} from '../params';

/** 画质增强（video.upscale）。 */
export const TOOLS_MODELS: CatalogModel[] = [
  /*
   * 画质增强（超分）三个档位。
   *
   * 官方定位就是「先低清生成、后画质增强」：低成本试错只跑 480p，
   * 定稿时再增强到 1080p。三档的区别在算法强度与处理速度：
   * 极速版（RTF≈3）适合批量，专业版算法最强但最慢（RTF 15–20）。
   */
  {
    id: 'volc-enhance-video-standard',
    displayName: '画质增强 标准版',
    vendor: '火山引擎',
    capabilities: [
      {
        capability: 'video.upscale',
        inputTransport: ['publicUrl'],
        async: true,
        resolutions: ['720p', '1080p', '2k', '4k'],
        protocols: ['volc-enhance-video'],
      },
    ],
    params: [...UPSCALE_PARAMS],
    defaults: {
      submitPath: '/api/v1/tools/enhance-video',
      pollPath: '/api/v1/tasks/{task_id}',
      toolVersion: 'standard',
      // AIGC 场景模板：短剧、广告这类 AI 生成内容用它。
      scene: 'aigc',
    },
    suggestedProviders: [
      { name: '火山 MediaKit', baseUrl: 'https://mediakit.cn-beijing.volces.com', protocol: 'volc-enhance-video' },
    ],
  },
  {
    id: 'volc-enhance-video-professional',
    displayName: '画质增强 专业版',
    vendor: '火山引擎',
    capabilities: [
      {
        capability: 'video.upscale',
        inputTransport: ['publicUrl'],
        async: true,
        resolutions: ['720p', '1080p', '2k', '4k'],
        protocols: ['volc-enhance-video'],
      },
    ],
    params: [...UPSCALE_PARAMS],
    defaults: {
      submitPath: '/api/v1/tools/enhance-video',
      pollPath: '/api/v1/tasks/{task_id}',
      toolVersion: 'professional',
    },
    suggestedProviders: [
      { name: '火山 MediaKit', baseUrl: 'https://mediakit.cn-beijing.volces.com', protocol: 'volc-enhance-video' },
    ],
  },
  {
    id: 'volc-enhance-video-fast',
    displayName: '画质增强 极速版',
    vendor: '火山引擎',
    capabilities: [
      {
        capability: 'video.upscale',
        inputTransport: ['publicUrl'],
        async: true,
        resolutions: ['720p', '1080p', '2k', '4k'],
        protocols: ['volc-enhance-video'],
      },
    ],
    params: [...UPSCALE_PARAMS],
    defaults: {
      submitPath: '/api/v1/tools/enhance-video-fast',
      pollPath: '/api/v1/tasks/{task_id}',
    },
    suggestedProviders: [
      { name: '火山 MediaKit', baseUrl: 'https://mediakit.cn-beijing.volces.com', protocol: 'volc-enhance-video' },
    ],
  },
];
