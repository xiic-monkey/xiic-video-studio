import { describe, expect, it } from 'vitest';
import type { ProviderProfile } from '../types';
import { edge, makeDoc, node, videoNode } from '../graph/testFixtures';
import {
  DRAFT_KEYS, DRAFT_PROFILES, DUB_KEYS, DUB_PROFILES, S3_HOST, TEST_KEYS, TEST_PROFILES, UPSCALE_KEYS, UPSCALE_PROFILES,
  assetRef, draftRun, succeededRun, testProject,
} from './runFixtures';
import { inboundTextAssetIds, prepareRun, type PrepareDeps } from './prepare';

function deps(patch: Partial<PrepareDeps> = {}): PrepareDeps {
  return {
    project: testProject,
    profiles: TEST_PROFILES,
    hasKeys: TEST_KEYS,
    runs: [],
    assets: {},
    texts: {},
    ...patch,
  };
}

describe('prepareRun', () => {
  it('blocks an empty prompt before spending anything', () => {
    const doc = makeDoc([node('t', 'text')], []);
    const outcome = prepareRun(doc, 't', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_PROMPT_EMPTY');
  });

  it('carries node-level reference assets into the request', () => {
    const doc = makeDoc([node('i', 'image', { prompt: '雨夜街头', referenceAssetIds: ['asset_front'] })], []);
    const outcome = prepareRun(doc, 'i', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.referenceAssetIds).toEqual(['asset_front']);
    // 参考图由后端按资产 id 解析，不混进连线输入。
    expect(outcome.request.inputs).toEqual([]);
  });

  it('图片素材节点连进参考图端口：图会随运行发出，节点按图生图处理', () => {
    const doc = makeDoc(
      [node('p', 'image_source', { assetId: 'asset_ref' }), node('i', 'image', { prompt: '雨夜街头' })],
      [edge('e1', 'p', 'i', 'image', 'references', 'reference_image')],
    );
    const outcome = prepareRun(doc, 'i', deps({
      assets: { asset_ref: assetRef('asset_ref', 'image', 'image/png') },
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.inputs).toEqual([
      { role: 'reference_image', assetId: 'asset_ref', kind: 'image', mime: 'image/png' },
    ]);
    // 连了参考图 → 能力从文生图切成图生图。
    expect(outcome.request.capability).toBe('image.edit');
  });

  it('素材节点接进参考图端口：静态素材不用先运行', () => {
    const doc = makeDoc(
      [node('m', 'image_source', { kind: 'image', assetId: 'asset_local' }), node('i', 'image', { prompt: '雨夜街头' })],
      [edge('e1', 'm', 'i', 'image', 'references', 'reference_image')],
    );
    const outcome = prepareRun(doc, 'i', deps({
      assets: { asset_local: assetRef('asset_local', 'image', 'image/png') },
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.inputs).toEqual([
      { role: 'reference_image', assetId: 'asset_local', kind: 'image', mime: 'image/png' },
    ]);
  });

  it('sends the catalog-resolved protocol so the backend does not fall back to the adapter default', () => {
    const doc = makeDoc([node('i', 'image', { prompt: '海报' })], []);
    const outcome = prepareRun(doc, 'i', deps());
    if (!outcome.ok) throw new Error('expected ok');
    expect(outcome.request.protocol).toBe('openai-images');
  });

  it('injects upstream text and appends it when the prompt does not reference it', () => {
    const doc = makeDoc(
      [node('t', 'text'), node('i', 'image', { prompt: '雨夜街头' })],
      [edge('e1', 't', 'i', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'i', deps({
      runs: [succeededRun('t', 'asset_text')],
      texts: { asset_text: '第一幕：告别的雨夜' },
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.promptSnapshot.text).toBe('雨夜街头\n\n第一幕：告别的雨夜');
    expect(outcome.request.capability).toBe('image.generate');
    // 自动路由：供应商留空，由后端按模型下的供应商顺序逐家尝试。
    expect(outcome.request.providerId).toBe('');
    expect(outcome.request.model).toBe('gpt-image-2.6-flare');
    expect(outcome.request.inputs).toEqual([]);
  });

  it('keeps an explicit variable reference instead of appending twice', () => {
    const doc = makeDoc(
      [node('t', 'text'), node('i', 'image', { prompt: '氛围：{{prompt}}' })],
      [edge('e1', 't', 'i', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'i', deps({
      runs: [succeededRun('t', 'asset_text')],
      texts: { asset_text: '压抑' },
    }));
    if (!outcome.ok) throw new Error('expected ok');
    expect(outcome.request.promptSnapshot.text).toBe('氛围：压抑');
  });

  it('角色拆解：原文进、规范进，角色名也进（上游文本素材不用先跑）', () => {
    const doc = makeDoc(
      [
        node('src', 'text_source', { text: '第三章 暗房。苏晚左手腕上有一道旧疤。' }),
        node('p', 'character_profile', { characterName: '苏晚' }),
      ],
      [edge('e1', 'src', 'p', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'p', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.capability).toBe('text.chat');
    const text = outcome.request.promptSnapshot.text;
    // 原文在最前，规范（含角色名）在最后。
    expect(text.startsWith('第三章 暗房。苏晚左手腕上有一道旧疤。')).toBe(true);
    expect(text).toContain('本次只拆解一个角色：苏晚');
    expect(text).toContain('（角色拆解规范）');
    // 原文只出现一次：补充要求里用了 {{text}} 会导致原文被追加两遍。
    expect(text.split('第三章 暗房').length - 1).toBe(1);
  });

  it('环境拆解 → 场景设定图：按「地点」只取档案里那一个地点，并去掉原文佐证', () => {
    const doc = makeDoc(
      [
        node('loc', 'location_profile', {
          profile: '地点：暗房\n空间：地下室，只有红灯\n原文佐证：\n「她推开暗房的门。」\n\n地点：街口\n空间：便利店招牌在闪',
        }),
        node('sc', 'scene', { layout: 'establish', locationName: '暗房' }),
      ],
      [edge('e1', 'loc', 'sc', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'sc', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.capability).toBe('image.generate');
    const text = outcome.request.promptSnapshot.text;
    // 只画暗房：另一个地点不进提示词。
    expect(text).toContain('空间：地下室，只有红灯');
    expect(text).not.toContain('街口');
    // 原文佐证是给人核对的引文，不该进画面。
    expect(text).not.toContain('她推开暗房的门');
    expect(text).toContain('（场景设定图规范）');
    expect(text).toContain('本次只画这个地点：暗房');
    // 场景是宽画幅：默认横版，不是竖版。
    expect(outcome.request.params.size).toBe('1536x1024');
  });

  it('环境拆解 → 场景设定图：档案里多个地点又没填「地点」时拦下，不画拼图', () => {
    const doc = makeDoc(
      [
        node('loc', 'location_profile', {
          profile: '地点：暗房\n空间：地下室，只有红灯\n\n地点：街口\n空间：便利店招牌在闪',
        }),
        node('sc', 'scene', {}),
      ],
      [edge('e1', 'loc', 'sc', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'sc', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('SCENE_LOCATION_REQUIRED');
  });

  it('环境拆解 → 场景设定图：填了档案里没有的地点时拦下', () => {
    const doc = makeDoc(
      [
        node('loc', 'location_profile', { profile: '地点：暗房\n空间：地下室，只有红灯' }),
        node('sc', 'scene', { locationName: '天台' }),
      ],
      [edge('e1', 'loc', 'sc', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'sc', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('SCENE_LOCATION_NOT_FOUND');
  });

  it('环境拆解 → 场景设定图：档案里只有一个地点时不用问，直接用那一个', () => {
    const doc = makeDoc(
      [
        node('loc', 'location_profile', { profile: '地点：暗房\n空间：地下室，只有红灯\n原文佐证：\n「她推开暗房的门。」' }),
        node('sc', 'scene', {}),
      ],
      [edge('e1', 'loc', 'sc', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'sc', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    const text = outcome.request.promptSnapshot.text;
    expect(text).toContain('空间：地下室，只有红灯');
    expect(text).not.toContain('她推开暗房的门');
  });

  it('场景角色合成：角色档案与环境档案都进提示词，规范也在', () => {
    const doc = makeDoc(
      [
        node('c', 'character_profile', { profile: '角色：苏晚\n外貌：黑色短发，右眼下有疤' }),
        node('l', 'location_profile', { profile: '地点：暗房\n空间：地下室，只有红灯' }),
        node('s', 'scene_cast', { prompt: '她推开门，站在红灯下' }),
      ],
      [
        edge('e1', 'c', 's', 'text', 'characterProfile', 'prompt'),
        edge('e2', 'l', 's', 'text', 'locationProfile', 'prompt'),
      ],
    );
    const outcome = prepareRun(doc, 's', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.capability).toBe('image.generate');
    const text = outcome.request.promptSnapshot.text;
    expect(text).toContain('黑色短发，右眼下有疤');
    expect(text).toContain('地下室，只有红灯');
    expect(text).toContain('（场景角色合成规范）');
  });

  it('场景角色合成：环境档案里有多个地点时得先指认地点，不画拼图', () => {
    const doc = makeDoc(
      [
        node('l', 'location_profile', { profile: '地点：暗房\n空间：地下室，只有红灯\n\n地点：街口\n空间：便利店招牌在闪' }),
        node('s', 'scene_cast', { prompt: '她推开门' }),
      ],
      [edge('e1', 'l', 's', 'text', 'locationProfile', 'prompt')],
    );
    const outcome = prepareRun(doc, 's', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('SCENE_LOCATION_REQUIRED');
  });

  it('场景角色合成：连了参考图按图生图跑，角色参考图排在场景参考图前面', () => {
    const doc = makeDoc(
      [
        node('cr', 'character', { prompt: '短发女侦探' }),
        node('cs', 'scene', { prompt: '地下室' }),
        node('s', 'scene_cast', { prompt: '她站在灯下' }),
      ],
      [
        // 故意先连场景参考图：顺序按端口定义排，不按连线先后。
        edge('e1', 'cs', 's', 'image', 'sceneRefs', 'reference_image'),
        edge('e2', 'cr', 's', 'image', 'characterRefs', 'reference_image'),
      ],
    );
    const outcome = prepareRun(doc, 's', deps({
      runs: [succeededRun('cr', 'asset_char'), succeededRun('cs', 'asset_scene')],
      assets: {
        asset_char: assetRef('asset_char', 'image', 'image/png'),
        asset_scene: assetRef('asset_scene', 'image', 'image/png'),
      },
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.capability).toBe('image.edit');
    expect(outcome.request.inputs.map((item) => item.assetId)).toEqual(['asset_char', 'asset_scene']);
    // 输入清单与素材顺序一致：跑完的记录里也是「角色在前、场景在后」。
    expect(outcome.request.inputAssetIds).toEqual(['asset_char', 'asset_scene']);
  });

  it('引用 {{text}} 时上游原文不会被追加两遍', () => {
    // 上游从「提示词」端口接进来时，prompt 与 text 是同一份内容。
    // 模板里写了 {{text}} 就不能再自动追加 {{prompt}}，否则原文会重复两遍。
    const doc = makeDoc(
      [node('src', 'text_source', { text: '第三章 暗房。' }), node('p', 'chapter_script', { title: '第 3 集' })],
      [edge('e1', 'src', 'p', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'p', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    const text = outcome.request.promptSnapshot.text;
    expect(text.split('第三章 暗房').length - 1).toBe(1);
  });

  it('补充要求里写 {{ text }}（带空格）也不会让原文重复两遍', () => {
    const doc = makeDoc(
      [node('src', 'text_source', { text: '第三章 暗房。' }), node('p', 'chapter_script', { prompt: '按这个改写：{{ text }}' })],
      [edge('e1', 'src', 'p', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'p', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    const text = outcome.request.promptSnapshot.text;
    expect(text.split('第三章 暗房').length - 1).toBe(1);
  });

  it('朗读文本：上游接进「文本」端口时替换台词，不拼在后面', () => {
    // 拼在后面会把整段剧本、整份角色设定当成台词一起念出来。
    const doc = makeDoc(
      [node('s', 'script', { body: '第一幕：雨夜街头。' }), node('a', 'audio', { text: '台词：你好啊。' })],
      [edge('e1', 's', 'a', 'script', 'text', 'prompt')],
    );
    const outcome = prepareRun(doc, 'a', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.params.text).toBe('第一幕：雨夜街头。');
    expect(outcome.request.promptSnapshot.text).toBe('第一幕：雨夜街头。');
  });

  it('朗读文本：没有上游时用节点里的台词', () => {
    const doc = makeDoc([node('a', 'audio', { text: '台词：你好啊。' })], []);
    const outcome = prepareRun(doc, 'a', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.params.text).toBe('台词：你好啊。');
  });

  it('routes media inputs with the edge role and flips the capability to edit', () => {
    const doc = makeDoc(
      [node('a', 'image'), node('i', 'image', { prompt: '换成红衣' })],
      [edge('e1', 'a', 'i', 'image', 'references', 'reference_image')],
    );
    const outcome = prepareRun(doc, 'i', deps({
      runs: [succeededRun('a', 'asset_img')],
      assets: { asset_img: assetRef('asset_img', 'image', 'image/png') },
    }));
    if (!outcome.ok) throw new Error('expected ok');
    expect(outcome.request.capability).toBe('image.edit');
    expect(outcome.request.inputs).toEqual([
      { role: 'reference_image', assetId: 'asset_img', kind: 'image', mime: 'image/png' },
    ]);
    expect(outcome.request.inputAssetIds).toEqual(['asset_img']);
  });

  it('injects a saved mask as a dedicated input for the inpaint node', () => {
    const doc = makeDoc(
      [node('a', 'image'), node('p', 'inpaint', { prompt: '换掉背景', maskAssetId: 'mask_1' })],
      [edge('e1', 'a', 'p', 'image', 'source', 'source_image')],
    );
    const outcome = prepareRun(doc, 'p', deps({
      runs: [succeededRun('a', 'asset_src')],
      assets: {
        asset_src: assetRef('asset_src', 'image', 'image/png'),
        mask_1: assetRef('mask_1', 'image', 'image/png'),
      },
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.capability).toBe('image.edit');
    expect(outcome.request.inputs).toEqual([
      { role: 'source_image', assetId: 'asset_src', kind: 'image', mime: 'image/png' },
      { role: 'mask', assetId: 'mask_1', kind: 'image', mime: 'image/png' },
    ]);
    expect(outcome.request.promptSnapshot.text).toContain('只重绘蒙版标记的白色区域');
  });

  it('blocks inpaint when no mask has been saved', () => {
    const doc = makeDoc(
      [node('a', 'image'), node('p', 'inpaint', { prompt: '换掉背景' })],
      [edge('e1', 'a', 'p', 'image', 'source', 'source_image')],
    );
    const outcome = prepareRun(doc, 'p', deps({
      runs: [succeededRun('a', 'asset_src')],
      assets: { asset_src: assetRef('asset_src', 'image', 'image/png') },
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('RUN_MASK_MISSING');
  });

  it('blocks inpaint when the model does not accept a mask', () => {
    const custom: ProviderProfile = {
      ...TEST_PROFILES[0],
      models: [{
        id: 'custom-edit',
        displayName: 'Custom Edit',
        capabilities: [{
          capability: 'image.edit', inputTransport: ['dataUrl'], async: false,
          supportsMask: false,
        }],
      }],
    };
    const doc = makeDoc(
      [
        node('a', 'image'),
        node('p', 'inpaint', { prompt: '换掉背景', maskAssetId: 'mask_1', model: 'custom-edit' }),
      ],
      [edge('e1', 'a', 'p', 'image', 'source', 'source_image')],
    );
    const outcome = prepareRun(doc, 'p', deps({
      profiles: [custom],
      hasKeys: { 'openai-compatible': true },
      runs: [succeededRun('a', 'asset_src')],
      assets: {
        asset_src: assetRef('asset_src', 'image', 'image/png'),
        mask_1: assetRef('mask_1', 'image', 'image/png'),
      },
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('CAP_MASK_UNSUPPORTED');
  });

  it('重新生成不复用缓存资产，但保留同一个缓存键', () => {
    const doc = makeDoc([node('i', 'image', { prompt: '海报' })], []);
    const first = prepareRun(doc, 'i', deps());
    if (!first.ok) throw new Error('expected ok');
    const cacheKey = first.request.cacheKey;

    const previous = succeededRun('i', 'asset_out', cacheKey);
    const cached = prepareRun(doc, 'i', deps({ runs: [previous] }));
    if (!cached.ok) throw new Error('expected ok');
    expect(cached.cached).toBe(true);
    expect(cached.request.cachedAssetId).toBe('asset_out');

    const again = prepareRun(doc, 'i', deps({ runs: [previous] }), { regenerate: true });
    if (!again.ok) throw new Error('expected ok');
    expect(again.cached).toBe(false);
    expect(again.request.cachedAssetId).toBeUndefined();
    // 缓存键不变：输入没变，新结果不该被判成「结果已过期」。
    expect(again.request.cacheKey).toBe(cacheKey);
  });

  it('feeds a connected system port into params instead of the prompt', () => {
    const doc = makeDoc(
      [node('s', 'text'), node('t', 'text', { prompt: '写分镜' })],
      [edge('e1', 's', 't', 'text', 'system', 'prompt')],
    );
    const outcome = prepareRun(doc, 't', deps({
      runs: [succeededRun('s', 'asset_sys')],
      texts: { asset_sys: '你是短剧编剧' },
    }));
    if (!outcome.ok) throw new Error('expected ok');
    expect(outcome.request.params.system).toBe('你是短剧编剧');
    // 上游系统提示只进 params.system，不混进正文；正文是提示词加节点规范。
    expect(outcome.request.promptSnapshot.text).toContain('写分镜');
    expect(outcome.request.promptSnapshot.text).not.toContain('你是短剧编剧');
    expect(outcome.request.promptSnapshot.text).toContain('（文本生成规范）');
  });

  it('appends the upstream system prompt after the local one instead of replacing it', () => {
    const doc = makeDoc(
      [node('s', 'text'), node('t', 'text', { prompt: '写分镜', system: '本地系统提示' })],
      [edge('e1', 's', 't', 'text', 'system', 'prompt')],
    );
    const outcome = prepareRun(doc, 't', deps({
      runs: [succeededRun('s', 'asset_sys')],
      texts: { asset_sys: '你是短剧编剧' },
    }));
    if (!outcome.ok) throw new Error('expected ok');
    expect(outcome.request.params.system).toBe('本地系统提示\n\n你是短剧编剧');
    expect(outcome.request.promptSnapshot.text).toContain('写分镜');
    expect(outcome.request.promptSnapshot.text).not.toContain('你是短剧编剧');
  });

  it('keeps the local system prompt when no upstream system is connected', () => {
    const doc = makeDoc([node('t', 'text', { prompt: '写分镜', system: '本地系统提示' })], []);
    const outcome = prepareRun(doc, 't', deps());
    if (!outcome.ok) throw new Error('expected ok');
    expect(outcome.request.params.system).toBe('本地系统提示');
  });

  it('refuses a public-url-only model when the asset host is not configured', () => {
    const doc = makeDoc(
      [node('f', 'image'), videoNode('v', { mode: 'firstLast', prompt: '镜头推进' })],
      [edge('e1', 'f', 'v', 'image', 'start', 'first_frame')],
    );
    const base = deps({
      runs: [succeededRun('f', 'asset_frame')],
      assets: { asset_frame: assetRef('asset_frame', 'image', 'image/png') },
    });
    const blocked = prepareRun(doc, 'v', base);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.issues.map((issue) => issue.code)).toContain('CAP_PUBLIC_URL_REQUIRED');

    const allowed = prepareRun(doc, 'v', { ...base, assetHost: S3_HOST });
    if (!allowed.ok) throw new Error('expected ok with s3 host');
    expect(allowed.request.inputs[0]).toEqual({ role: 'first_frame', assetId: 'asset_frame', kind: 'image', mime: 'image/png' });
  });

  it('blocks a public-url-only model when only node-level references are present', () => {
    const doc = makeDoc([videoNode('v', { prompt: '镜头推进', referenceAssetIds: ['asset_ref'] })], []);
    const base = deps({
      profiles: [TEST_PROFILES[1]],
      hasKeys: { 'minimax-h3': true },
      assets: { asset_ref: assetRef('asset_ref', 'image', 'image/png') },
    });
    const blocked = prepareRun(doc, 'v', base);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.issues.map((issue) => issue.code)).toContain('CAP_PUBLIC_URL_REQUIRED');
    const allowed = prepareRun(doc, 'v', { ...base, assetHost: S3_HOST });
    expect(allowed.ok).toBe(true);
  });

  it('rejects an unsupported resolution before submitting', () => {
    const doc = makeDoc([videoNode('v', { resolution: '4K' })], []);
    const outcome = prepareRun(doc, 'v', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_RESOLUTION_UNSUPPORTED');
  });

  it('rejects reference images beyond the model limit', () => {
    const refs = Array.from({ length: 5 }, (_, index) => node(`r${index}`, 'image'));
    const doc = makeDoc(
      [...refs, node('i', 'image', { prompt: '融合参考' })],
      refs.map((ref, index) => edge(`e${index}`, ref.id, 'i', 'image', 'references', 'reference_image')),
    );
    const outcome = prepareRun(doc, 'i', deps({
      runs: refs.map((ref, index) => succeededRun(ref.id, `asset_${index}`)),
      assets: Object.fromEntries(refs.map((_, index) => [`asset_${index}`, assetRef(`asset_${index}`, 'image', 'image/png')])),
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_REFERENCE_LIMIT');
  });

  it('counts the style reference against the image quota', () => {
    const refs = Array.from({ length: 4 }, (_, index) => node(`r${index}`, 'image'));
    const doc = makeDoc(
      [...refs, node('i', 'image', { prompt: '融合参考' })],
      [
        ...refs.map((ref, index) => edge(`e${index}`, ref.id, 'i', 'image', 'references', 'reference_image')),
        edge('estyle', 'r0', 'i', 'image', 'style', 'style_ref'),
      ],
    );
    const outcome = prepareRun(doc, 'i', deps({
      runs: refs.map((ref, index) => succeededRun(ref.id, `asset_${index}`)),
      assets: Object.fromEntries(refs.map((_, index) => [`asset_${index}`, assetRef(`asset_${index}`, 'image', 'image/png')])),
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_REFERENCE_LIMIT');
  });

  it('blocks the first-last-frame mode when node-level references are present', () => {
    const doc = makeDoc(
      [
        node('f1', 'image'), node('f2', 'image'),
        videoNode('v', { mode: 'firstLast', referenceAssetIds: ['asset_ref'] }),
      ],
      [
        edge('e1', 'f1', 'v', 'image', 'start', 'first_frame'),
        edge('e2', 'f2', 'v', 'image', 'end', 'last_frame'),
      ],
    );
    const outcome = prepareRun(doc, 'v', deps({
      assetHost: S3_HOST,
      runs: [succeededRun('f1', 'asset_f1'), succeededRun('f2', 'asset_f2')],
      assets: {
        asset_f1: assetRef('asset_f1', 'image', 'image/png'),
        asset_f2: assetRef('asset_f2', 'image', 'image/png'),
      },
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_MODE_CONFLICT');
      expect(outcome.issues[0].message).toContain('首尾帧模式下不能同时使用参考图');
    }
  });

  it('blocks the native audio switch for a model without native audio', () => {
    const seedance: ProviderProfile = {
      ...TEST_PROFILES[1],
      models: [{
        id: 'doubao-seedance-2-5-260628',
        displayName: 'Seedance 1.0 Pro',
        capabilities: [{
          capability: 'video.generate',
          modes: ['t2v', 'firstLast', 'reference'],
          durations: { min: 4, max: 30, step: 1 },
          ratios: ['16:9', '9:16'],
          resolutions: ['480p', '720p', '1080p'],
          supportsNativeAudio: false,
          inputTransport: ['publicUrl'],
          async: true,
        }],
      }],
    };
    const doc = makeDoc([videoNode('v', { generateAudio: true })], []);
    const outcome = prepareRun(doc, 'v', deps({
      profiles: [seedance],
      hasKeys: { 'minimax-h3': true },
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_MODE_UNSUPPORTED');
      expect(outcome.issues[0].message).toContain('不支持生成原生音频');
    }
  });

  it('sends the catalog resolution when the node has none', () => {
    const seedance: ProviderProfile = {
      ...TEST_PROFILES[1],
      models: [{
        id: 'doubao-seedance-2-5-260628',
        displayName: 'Seedance 2.5',
        capabilities: [{
          capability: 'video.generate',
          modes: ['t2v', 'firstLast', 'reference'],
          durations: { min: 4, max: 30, step: 1 },
          ratios: ['16:9', '9:16'],
          resolutions: ['480p', '720p', '1080p', '4k'],
          inputTransport: ['publicUrl'],
          async: true,
        }],
      }],
    };
    const doc = makeDoc([videoNode('v')], []);
    const outcome = prepareRun(doc, 'v', deps({
      profiles: [seedance],
      hasKeys: { 'minimax-h3': true },
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.params.resolution).toBe('720p');
    // Seedance 2.x 默认生成有声视频。
    expect(outcome.request.params.generateAudio).toBe(true);
  });

  it('estimates cost from the priced capability', () => {
    const doc = makeDoc([node('i', 'image', { prompt: '海报', count: 3 })], []);
    const outcome = prepareRun(doc, 'i', deps());
    if (!outcome.ok) throw new Error('expected ok');
    expect(outcome.cost).toEqual({ amount: 0.12, currency: 'CNY', unit: '张', breakdown: { count: 3 } });
    expect(outcome.cached).toBe(false);
  });

  it('flags a missing price instead of silently estimating zero', () => {
    const doc = makeDoc([videoNode('v')], []);
    const outcome = prepareRun(doc, 'v', deps());
    if (!outcome.ok) throw new Error('expected ok');
    expect(outcome.cost).toBeUndefined();
  });

  it('reports unresolved prompt variables', () => {
    const doc = makeDoc([node('i', 'image', { prompt: '{{character.name}} 出场' })], []);
    const outcome = prepareRun(doc, 'i', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('PROMPT_MISSING_VARIABLE');
  });

  it('reuses the previous run when the cache key matches', () => {
    const doc = makeDoc([node('i', 'image', { prompt: '海报' })], []);
    const first = prepareRun(doc, 'i', deps());
    if (!first.ok) throw new Error('expected ok');
    const stored = succeededRun('i', 'asset_out', first.request.cacheKey);
    const second = prepareRun(doc, 'i', deps({
      runs: [stored],
      assets: { asset_out: assetRef('asset_out', 'image', 'image/png') },
    }));
    if (!second.ok) throw new Error('expected cache hit');
    expect(second.cached).toBe(true);
    expect(second.request.cachedAssetId).toBe('asset_out');
    expect(second.request.cacheKey).toBe(first.request.cacheKey);
  });

  it('blocks the run when an upstream node has no usable output yet', () => {
    const doc = makeDoc(
      [node('t', 'text', { prompt: '上游' }), node('i', 'image', { prompt: '海报' })],
      [edge('e1', 't', 'i', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'i', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.map((issue) => issue.code)).toContain('RUN_UPSTREAM_MISSING');
      expect(outcome.issues[0].message).toContain('上游「文本 / LLM」还没有可用结果，请先运行该上游节点');
    }
  });

  it('blocks the run when an upstream text cannot be read', () => {
    const doc = makeDoc(
      [node('t', 'text', { prompt: '上游' }), node('i', 'image', { prompt: '海报' })],
      [edge('e1', 't', 'i', 'text', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'i', deps({
      runs: [succeededRun('t', 'asset_text')],
      texts: { asset_text: '   ' },
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.map((issue) => issue.code)).toContain('RUN_UPSTREAM_TEXT_EMPTY');
      expect(outcome.issues[0].message).toContain('上游「文本 / LLM」的文本读取失败或为空，请先重新运行该上游节点');
    }
  });

  it('returns the graph error when the node itself is invalid', () => {
    const doc = makeDoc([videoNode('v', { duration: 4 })], []);
    const outcome = prepareRun(doc, 'v', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_DURATION_RANGE');
  });

  it('asks the user to save the API key when the supporting provider has none', () => {
    const doc = makeDoc([videoNode('v')], []);
    const outcome = prepareRun(doc, 'v', deps({
      hasKeys: { 'openai-compatible': true, 'minimax-h3': false },
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.map((issue) => issue.code)).toContain('PROVIDER_KEY_MISSING');
      expect(outcome.issues[0].message).toContain('MiniMax H3');
    }
  });

  it('refuses nodes that cannot run', () => {
    const doc = makeDoc([node('n', 'note', { text: '备忘' })], []);
    const outcome = prepareRun(doc, 'n', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('RUN_NOT_RUNNABLE');
  });
});

describe('剧本节点的输出', () => {
  it('feeds the script body into a downstream prompt without running the script node', () => {
    const doc = makeDoc(
      [node('s', 'script', { title: '雨夜', body: '第一幕：告别的雨夜' }), node('i', 'image', { prompt: '分镜' })],
      [edge('e1', 's', 'i', 'script', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'i', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.promptSnapshot.text).toBe('分镜\n\n第一幕：告别的雨夜');
    // 剧本节点没有产物资产，内联正文不算连线输入。
    expect(outcome.request.inputs).toEqual([]);
    expect(outcome.request.inputAssetIds).toEqual([]);
  });

  it('feeds the beats field into a downstream prompt', () => {
    const doc = makeDoc(
      [node('s', 'script', { body: '第一幕', beats: '1. 雨夜告别\n2. 追车' }), node('i', 'image', { prompt: '分镜' })],
      [edge('e1', 's', 'i', 'beats', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'i', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.promptSnapshot.text).toBe('分镜\n\n1. 雨夜告别\n2. 追车');
  });

  it('blocks the run when the script node has neither body nor a result', () => {
    const doc = makeDoc(
      [node('s', 'script'), node('i', 'image', { prompt: '海报' })],
      [edge('e1', 's', 'i', 'script', 'prompt', 'prompt')],
    );
    const outcome = prepareRun(doc, 'i', deps());
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.map((issue) => issue.code)).toContain('RUN_UPSTREAM_TEXT_EMPTY');
    }
  });

  it('runs the script node as a text generation and asks for the json contract', () => {
    const doc = makeDoc([node('s', 'script', { title: '雨夜', prompt: '写一场告别戏' })], []);
    const outcome = prepareRun(doc, 's', deps());
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.capability).toBe('text.chat');
    expect(outcome.request.promptSnapshot.text).toContain('"script"');
    expect(outcome.request.promptSnapshot.text).toContain('写一场告别戏');
  });
});

describe('inboundTextAssetIds', () => {
  it('lists only upstream text assets the controller must read', () => {
    const doc = makeDoc(
      [node('t', 'text'), node('a', 'image'), node('i', 'image', { prompt: 'p' })],
      [
        edge('e1', 't', 'i', 'text', 'prompt', 'prompt'),
        edge('e2', 'a', 'i', 'image', 'references', 'reference_image'),
      ],
    );
    const runs = [succeededRun('t', 'asset_text'), succeededRun('a', 'asset_img')];
    const assets = { asset_img: assetRef('asset_img', 'image', 'image/png') };
    expect(inboundTextAssetIds(doc, 'i', runs, assets)).toEqual(['asset_text']);
  });
});

describe('草稿档与定稿', () => {
  it('草稿档要求模型支持，且分辨率必须是 480p', () => {
    const doc = makeDoc([videoNode('v', { tier: 'draft', resolution: '480p' })], []);
    const outcome = prepareRun(doc, 'v', deps({
      profiles: DRAFT_PROFILES, hasKeys: DRAFT_KEYS,
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.params.draft).toBe(true);
    expect(outcome.request.params.resolution).toBe('480p');
  });

  it('草稿档分辨率不对时报错并说清要改成 480p', () => {
    const doc = makeDoc([videoNode('v', { tier: 'draft', resolution: '720p' })], []);
    const outcome = prepareRun(doc, 'v', deps({
      profiles: DRAFT_PROFILES, hasKeys: DRAFT_KEYS,
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_RESOLUTION_UNSUPPORTED');
      expect(outcome.issues[0].message).toContain('480p');
    }
  });

  it('模型不支持草稿档时直接拦下', () => {
    const doc = makeDoc([videoNode('v', { tier: 'draft', resolution: '480p' })], []);
    const outcome = prepareRun(doc, 'v', deps({
      profiles: TEST_PROFILES, hasKeys: TEST_KEYS,
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('CAP_DRAFT_UNSUPPORTED');
  });

  it('定稿档没有草稿样片时报错', () => {
    const doc = makeDoc([videoNode('v', { tier: 'finalFromDraft', resolution: '1080p' })], []);
    const outcome = prepareRun(doc, 'v', deps({
      profiles: DRAFT_PROFILES, hasKeys: DRAFT_KEYS,
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_DRAFT_MISSING');
  });

  it('定稿档沿用草稿样片的任务 id', () => {
    const doc = makeDoc([videoNode('v', { tier: 'finalFromDraft', resolution: '1080p' })], []);
    const outcome = prepareRun(doc, 'v', deps({
      profiles: DRAFT_PROFILES, hasKeys: DRAFT_KEYS,
      runs: [draftRun('v', 'task-1')],
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.params.draftTaskId).toBe('task-1');
    expect(outcome.request.params.draft).toBeUndefined();
  });

  it('定稿分辨率不是 1080p/4k 时报错', () => {
    const doc = makeDoc([videoNode('v', { tier: 'finalFromDraft', resolution: '720p' })], []);
    const outcome = prepareRun(doc, 'v', deps({
      profiles: DRAFT_PROFILES, hasKeys: DRAFT_KEYS,
      runs: [draftRun('v', 'task-1')],
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('PARAM_RESOLUTION_UNSUPPORTED');
  });
});

describe('画质增强节点', () => {
  function upscaleDoc() {
    return makeDoc(
      [videoNode('v'), node('u', 'upscale', { resolution: '1080p' })],
      [edge('e1', 'v', 'u', 'video', 'source', 'reference_video')],
    );
  }

  it('不需要提示词，上游视频作为待增强素材发出', () => {
    const outcome = prepareRun(upscaleDoc(), 'u', deps({
      profiles: UPSCALE_PROFILES, hasKeys: UPSCALE_KEYS,
      runs: [succeededRun('v', 'asset_video')],
      assets: { asset_video: assetRef('asset_video', 'video', 'video/mp4') },
      assetHost: S3_HOST,
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.capability).toBe('video.upscale');
    expect(outcome.request.params.resolution).toBe('1080p');
    expect(outcome.request.inputs).toEqual([
      { role: 'reference_video', assetId: 'asset_video', kind: 'video', mime: 'video/mp4' },
    ]);
  });

  it('没有配置公网素材外链时报错：该接口只收公网链接', () => {
    const outcome = prepareRun(upscaleDoc(), 'u', deps({
      profiles: UPSCALE_PROFILES, hasKeys: UPSCALE_KEYS,
      runs: [succeededRun('v', 'asset_video')],
      assets: { asset_video: assetRef('asset_video', 'video', 'video/mp4') },
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('CAP_PUBLIC_URL_REQUIRED');
  });

  it('上游还没跑过时拦下', () => {
    const outcome = prepareRun(upscaleDoc(), 'u', deps({
      profiles: UPSCALE_PROFILES, hasKeys: UPSCALE_KEYS,
      assetHost: S3_HOST,
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('RUN_UPSTREAM_MISSING');
  });
});

describe('视频翻配节点', () => {
  function dubDoc(data: Record<string, unknown> = {}) {
    return makeDoc(
      [videoNode('v'), node('d', 'dub', { targetLanguage: 'fr', dialogueEnhancement: 'medium', ...data })],
      [edge('e1', 'v', 'd', 'video', 'source', 'reference_video')],
    );
  }

  it('不需要提示词，上游视频作为待翻配素材发出', () => {
    const outcome = prepareRun(dubDoc(), 'd', deps({
      profiles: DUB_PROFILES, hasKeys: DUB_KEYS,
      runs: [succeededRun('v', 'asset_video')],
      assets: { asset_video: assetRef('asset_video', 'video', 'video/mp4') },
      assetHost: S3_HOST,
    }));
    if (!outcome.ok) throw new Error(outcome.issues.map((issue) => issue.message).join('；'));
    expect(outcome.request.capability).toBe('video.dub');
    // 目标语言与人声增强档位必须真的下发，否则上游按默认语言翻。
    expect(outcome.request.params.targetLanguage).toBe('fr');
    expect(outcome.request.params.dialogueEnhancement).toBe('medium');
    expect(outcome.request.inputs).toEqual([
      { role: 'reference_video', assetId: 'asset_video', kind: 'video', mime: 'video/mp4' },
    ]);
  });

  it('没有配置公网素材外链时报错：该接口只收公网链接', () => {
    const outcome = prepareRun(dubDoc(), 'd', deps({
      profiles: DUB_PROFILES, hasKeys: DUB_KEYS,
      runs: [succeededRun('v', 'asset_video')],
      assets: { asset_video: assetRef('asset_video', 'video', 'video/mp4') },
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('CAP_PUBLIC_URL_REQUIRED');
  });

  it('没接视频时报错：翻配必须有素材', () => {
    const doc = makeDoc([node('d', 'dub', { targetLanguage: 'fr' })], []);
    const outcome = prepareRun(doc, 'd', deps({
      profiles: DUB_PROFILES, hasKeys: DUB_KEYS,
      assetHost: S3_HOST,
    }));
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.issues.map((issue) => issue.code)).toContain('GRAPH_REQUIRED_INPUT');
  });
});
