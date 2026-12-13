import { describe, expect, it } from 'vitest';
import { edge, makeDoc, node, videoNode } from './testFixtures';
import { applyGraphCommand } from './commands';
import { decideConnection, planModeSwitch } from './connection';
import { validateBoard, validateConnection } from './validate';

/**
 * 断言某条问题存在，且严重级别是 error。
 *
 * 只比对 code 是不够的：prepareRun 只拦 severity === 'error' 的问题，
 * 一旦这条校验被降级成 warning，接不上就会变成「只提示不拦截」，
 * 而只比对 code 的断言照样通过。
 */
function expectError(issues: { code: string; severity: string }[], code: string) {
  expect(issues, code).toContainEqual(expect.objectContaining({ code, severity: 'error' }));
}

describe('validateConnection', () => {
  it('accepts a text prompt into an image node', () => {
    const doc = makeDoc([node('t', 'text'), node('i', 'image')], []);
    expect(validateConnection(doc, 't', 'text', 'i', 'prompt')).toEqual([]);
  });

  it('rejects an image into the hidden start port of a text-to-video node', () => {
    const doc = makeDoc([node('i', 'image'), node('v', 'video')], []);
    const issues = validateConnection(doc, 'i', 'image', 'v', 'start');
    expectError(issues, 'GRAPH_PORT_HIDDEN');
  });

  it('rejects a second source on a single-input port', () => {
    const doc = makeDoc(
      [node('t1', 'text'), node('t2', 'text'), node('i', 'image')],
      [edge('e1', 't1', 'i')],
    );
    const issues = validateConnection(doc, 't2', 'text', 'i', 'prompt');
    expectError(issues, 'GRAPH_SINGLE_INPUT');
  });

  it('rejects incompatible data types', () => {
    const doc = makeDoc([node('a', 'audio'), node('i', 'image')], []);
    const issues = validateConnection(doc, 'a', 'audio', 'i', 'references');
    expectError(issues, 'GRAPH_TYPE_MISMATCH');
  });
});

describe('端口兼容矩阵', () => {
  it('accepts the script output into any text input', () => {
    const doc = makeDoc([node('s', 'script'), node('t', 'text'), node('i', 'image')], []);
    expect(validateConnection(doc, 's', 'script', 't', 'context')).toEqual([]);
    expect(validateConnection(doc, 's', 'script', 'i', 'prompt')).toEqual([]);
  });

  it('accepts the beats output into a text input', () => {
    const doc = makeDoc([node('s', 'script'), node('t', 'text')], []);
    expect(validateConnection(doc, 's', 'beats', 't', 'context')).toEqual([]);
  });

  it('rejects the script output into an image input', () => {
    const doc = makeDoc([node('s', 'script'), node('i', 'image')], []);
    const issues = validateConnection(doc, 's', 'script', 'i', 'references');
    expectError(issues, 'GRAPH_TYPE_MISMATCH');
  });

  it('素材节点的端口类型固定：视频素材接不进参考图', () => {
    const videoAsset = makeDoc([node('v', 'video_source', { kind: 'video', assetId: 'a1' }), node('i', 'image')], []);
    const issues = validateConnection(videoAsset, 'v', 'video', 'i', 'references');
    expectError(issues, 'GRAPH_TYPE_MISMATCH');

    const imageAsset = makeDoc([node('p', 'image_source', { kind: 'image', assetId: 'a1' }), node('v', 'video', { mode: 'firstLast' })], []);
    expect(validateConnection(imageAsset, 'p', 'image', 'v', 'start')).toEqual([]);
  });

  it('图片素材节点能接进参考图与首尾帧端口', () => {
    const doc = makeDoc([node('p', 'image_source', { assetId: 'a1' }), node('i', 'image'), node('v', 'video', { mode: 'firstLast' })], []);
    expect(validateConnection(doc, 'p', 'image', 'i', 'references')).toEqual([]);
    expect(validateConnection(doc, 'p', 'image', 'i', 'style')).toEqual([]);
    expect(validateConnection(doc, 'p', 'image', 'v', 'start')).toEqual([]);
  });

  it('视频与音频素材接进各自的参考端口', () => {
    const doc = makeDoc([node('v', 'video_source', { assetId: 'a1' }), node('a', 'audio_source', { assetId: 'a2' }), node('n', 'video', { mode: 'reference' })], []);
    expect(validateConnection(doc, 'v', 'video', 'n', 'referenceVideo')).toEqual([]);
    expect(validateConnection(doc, 'a', 'audio', 'n', 'referenceAudio')).toEqual([]);
    // 类型不同就接不上。
    expectError(validateConnection(doc, 'a', 'audio', 'n', 'referenceVideo'), 'GRAPH_TYPE_MISMATCH');
  });

  it('文本素材能接进任何文本输入，图片素材不行', () => {
    const doc = makeDoc([node('x', 'text_source', { text: '设定' }), node('t', 'text'), node('i', 'image')], []);
    expect(validateConnection(doc, 'x', 'text', 't', 'context')).toEqual([]);
    expect(validateConnection(doc, 'x', 'text', 't', 'system')).toEqual([]);
    expect(validateConnection(doc, 'x', 'text', 'i', 'prompt')).toEqual([]);
    // 图片接不进文本端口。
    const withImage = makeDoc([node('p', 'image_source', { assetId: 'a1' }), node('t', 'text')], []);
    expectError(validateConnection(withImage, 'p', 'image', 't', 'context'), 'GRAPH_TYPE_MISMATCH');
  });
});

/**
 * 视频节点的素材端口随模式整体切换，所以「能不能连」有两层：
 * 类型对不对（校验层），以及当前模式收不收这个端口（模式层）。
 * 这里盯住第二层：它曾经让「出图节点 → 视频参考图」永远接不上，
 * 而用户看到的只是一句「当前节点模式不接受这个端口」。
 */
describe('连线决策：模式挡住了怎么办', () => {
  it('出图节点接进参考图端口：切到全能参考再连', () => {
    const doc = makeDoc([node('img', 'image'), videoNode('v', { mode: 't2v' })], []);
    const decision = decideConnection(doc, 'img', 'image', 'v', 'references');
    expect(decision).toEqual(expect.objectContaining({ action: 'switchMode', mode: 'reference' }));
    expect(decision.action === 'switchMode' && decision.message).toContain('全能参考');
  });

  it('已经是全能参考模式：直接连', () => {
    const doc = makeDoc([node('img', 'image'), videoNode('v', { mode: 'reference' })], []);
    expect(decideConnection(doc, 'img', 'image', 'v', 'references').action).toBe('connect');
  });

  it('首尾帧端口：切到首尾帧模式再连', () => {
    const doc = makeDoc([node('img', 'image'), videoNode('v', { mode: 't2v' })], []);
    const decision = decideConnection(doc, 'img', 'image', 'v', 'start');
    expect(decision).toEqual(expect.objectContaining({ action: 'switchMode', mode: 'firstLast' }));
  });

  it('提示词端口三个模式都收，不涉及切换', () => {
    const doc = makeDoc([node('t', 'text'), videoNode('v', { mode: 't2v' })], []);
    expect(decideConnection(doc, 't', 'text', 'v', 'prompt').action).toBe('connect');
  });

  it('类型不对的线不靠切模式解决：照旧拒绝', () => {
    const doc = makeDoc([node('a', 'audio'), videoNode('v', { mode: 't2v' })], []);
    const decision = decideConnection(doc, 'a', 'audio', 'v', 'references');
    expect(decision.action).toBe('reject');
    expect(decision.action === 'reject' && decision.message).toContain('不能连接');
  });

  it('切换会断掉已有连线时不动手，并把该怎么做说清楚', () => {
    const doc = makeDoc(
      [node('img', 'image'), node('frame', 'image'), videoNode('v', { mode: 'firstLast' })],
      [edge('e1', 'frame', 'v', 'image', 'start', 'first_frame')],
    );
    const decision = decideConnection(doc, 'img', 'image', 'v', 'references');
    expect(decision.action).toBe('reject');
    const message = decision.action === 'reject' ? decision.message : '';
    expect(message).toContain('首尾帧');
    expect(message).toContain('全能参考');
  });

  it('不是视频节点就没有模式可言', () => {
    const doc = makeDoc([node('img', 'image'), node('i', 'image')], []);
    expect(planModeSwitch(doc, 'i', 'references')).toBeUndefined();
    expect(decideConnection(doc, 'img', 'image', 'i', 'references').action).toBe('connect');
  });

  it('模型不支持目标模式时，不把节点推进跑不了的状态', () => {
    // magi-2-text-to-video 只收文生视频：切到全能参考后这个节点永远跑不了，
    // 与其留到运行那步才报 PARAM_MODE_UNSUPPORTED，不如现在就说明白。
    const doc = makeDoc(
      [node('img', 'image'), videoNode('v', { mode: 't2v', model: 'magi-2-text-to-video' })],
      [],
    );
    const decision = decideConnection(doc, 'img', 'image', 'v', 'references');
    expect(decision.action).toBe('reject');
    expect(decision.action === 'reject' && decision.message).toContain('不支持全能参考模式');
  });

  it('模型支持该模式时照常切，模型留空走自动路由也不拦', () => {
    const supported = makeDoc(
      [node('img', 'image'), videoNode('v', { mode: 't2v', model: 'doubao-seedance-2-5-260628' })],
      [],
    );
    expect(decideConnection(supported, 'img', 'image', 'v', 'references').action).toBe('switchMode');

    // 没选模型：自动路由会挑谁不知道，不拦。
    const auto = makeDoc([node('img', 'image'), videoNode('v', { mode: 't2v' })], []);
    expect(decideConnection(auto, 'img', 'image', 'v', 'references').action).toBe('switchMode');
  });

  it('切完模式再连线：这条边画布自己也认，节点能跑', () => {
    // 这是整条链的落点：出图节点 → 视频参考图，
    // 落库之后不能再冒出「模式冲突」这种自相矛盾的问题。
    const doc = makeDoc([node('scene', 'scene', { prompt: '暗房' }), videoNode('v', { mode: 't2v' })], []);
    const decision = decideConnection(doc, 'scene', 'image', 'v', 'references');
    expect(decision.action).toBe('switchMode');
    if (decision.action !== 'switchMode') return;
    const next = applyGraphCommand(doc, {
      type: 'connectWithMode',
      targetId: 'v',
      mode: decision.mode,
      // 走到生产的边：角色由 decideConnection 从端口推出，不在测试里手写。
      edge: decision.edge,
    });
    expect(next.nodes.v.data.mode).toBe('reference');
    expect(Object.values(next.edges)).toHaveLength(1);
    const issues = validateBoard(next, { providers: [] });
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });
});

describe('切换视频模式', () => {
  it('新模式不收的连线会被断掉', () => {
    const doc = makeDoc(
      [node('img', 'image'), videoNode('v', { mode: 'firstLast' })],
      [edge('e1', 'img', 'v', 'image', 'start', 'first_frame')],
    );
    const next = applyGraphCommand(doc, { type: 'setVideoMode', nodeId: 'v', mode: 'reference' });
    expect(next.nodes.v.data.mode).toBe('reference');
    expect(next.edges.e1).toBeUndefined();
  });

  it('提示词连线在三种模式间都留着', () => {
    const doc = makeDoc(
      [node('t', 'text'), videoNode('v', { mode: 't2v' })],
      [edge('e1', 't', 'v', 'text', 'prompt', 'prompt')],
    );
    const next = applyGraphCommand(doc, { type: 'setVideoMode', nodeId: 'v', mode: 'reference' });
    expect(next.edges.e1).toBeTruthy();
  });

  it('模式计划里会列出切换要断掉的线', () => {
    const doc = makeDoc(
      [node('img', 'image'), videoNode('v', { mode: 'firstLast' })],
      [edge('e1', 'img', 'v', 'image', 'start', 'first_frame')],
    );
    const plan = planModeSwitch(doc, 'v', 'references');
    expect(plan?.mode).toBe('reference');
    expect(plan?.dropped.map((item) => item.id)).toEqual(['e1']);
  });
});
