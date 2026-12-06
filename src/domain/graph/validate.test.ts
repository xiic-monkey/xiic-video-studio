import { describe, expect, it } from 'vitest';
import { emptyStyleGuide } from '../types';
import { validateBoard } from './validate';
import { edge, makeDoc, node, videoNode } from './testFixtures';

const ctx = { providers: [], styleGuide: emptyStyleGuide() };

/**
 * 断言某条问题存在，且严重级别是 error。
 *
 * 只比对 code 是不够的：prepareRun 只拦 severity === 'error' 的问题，
 * 一旦某条校验从 error 降级成 warning，这条连线就能跑出去了，
 * 而只比对 code 的断言照样通过。
 */
function expectError(issues: { code: string; severity: string }[], code: string) {
  expect(issues, code).toContainEqual(expect.objectContaining({ code, severity: 'error' }));
}

describe('validateBoard', () => {
  it('reports type mismatches', () => {
    const doc = makeDoc([node('text1', 'text'), node('img', 'image')], [
      edge('e1', 'text1', 'img', 'text', 'references', 'reference_image'),
    ]);
    expectError(validateBoard(doc, ctx), 'GRAPH_TYPE_MISMATCH');
  });

  it('reports duplicate single-input edges', () => {
    const doc = makeDoc(
      [node('t1', 'text'), node('t2', 'text'), node('img', 'image')],
      [
        edge('e1', 't1', 'img', 'text', 'prompt', 'prompt'),
        edge('e2', 't2', 'img', 'text', 'prompt', 'prompt'),
      ],
    );
    expectError(validateBoard(doc, ctx), 'GRAPH_SINGLE_INPUT');
  });

  it('rejects mixing frame and reference modes', () => {
    const doc = makeDoc(
      [node('img1', 'image', { prompt: 'frame' }), node('img2', 'image', { prompt: 'ref' }), videoNode('vid', { mode: 'firstLast', prompt: 'go' })],
      [
        edge('e1', 'img1', 'vid', 'image', 'start', 'first_frame'),
        edge('e2', 'img2', 'vid', 'image', 'references', 'reference_image'),
      ],
    );
    expectError(validateBoard(doc, ctx), 'VIDEO_MODE_CONFLICT');
  });

  it('requires a frame in firstLast mode', () => {
    const doc = makeDoc([videoNode('vid', { mode: 'firstLast', prompt: 'go' })], []);
    expectError(validateBoard(doc, ctx), 'PARAM_FRAME_REQUIRED');
  });

  it('文生视频模式不接受参考图：端口不可见，连上就是非法边', () => {
    const doc = makeDoc(
      [node('img', 'image', { prompt: 'ref' }), videoNode('vid', { mode: 't2v', prompt: 'go' })],
      [edge('e1', 'img', 'vid', 'image', 'references', 'reference_image')],
    );
    // 端口可见性与模式校验必须同一口径，否则会出现「能连上但跑不了」的死路。
    expectError(validateBoard(doc, ctx), 'GRAPH_PORT_HIDDEN');
  });

  it('reports cycles', () => {
    const doc = makeDoc([node('a', 'text'), node('b', 'text')], [edge('ab', 'a', 'b'), edge('ba', 'b', 'a')]);
    expectError(validateBoard(doc, ctx), 'GRAPH_CYCLE');
  });

  /**
   * 悬空连线只是提示，不该拦住运行：断掉的线用户随时可以重连。
   * 它的 severity 必须留在 warning，否则一次误删节点就会让整张画布跑不了。
   */
  it('keeps a broken edge as a warning instead of blocking the board', () => {
    const doc = makeDoc([node('a', 'text')], []);
    const withGhost = {
      ...doc,
      edges: {
        ghost: { id: 'ghost', source: 'missing', target: 'a', sourcePort: 'text', targetPort: 'prompt', role: 'prompt' as const, createdAt: '2026-10-31T00:00:00.000Z' },
      },
    };
    const issues = validateBoard(withGhost, ctx);
    const broken = issues.find((issue) => issue.code === 'GRAPH_BROKEN_EDGE');
    expect(broken, '应报出悬空连线').toBeDefined();
    expect(broken!.severity).toBe('warning');
  });

  it('上游接了提示词时，业务节点不再要求本地手写提示词', () => {
    const withoutUpstream = makeDoc([node('c', 'character')], []);
    expectError(validateBoard(withoutUpstream, ctx), 'PROMPT_EMPTY');
    // 角色拆解 → 三视图：档案正文就是提示词，本地不必再写一遍。
    const withUpstream = makeDoc(
      [node('p', 'character_profile', { characterName: '苏晚', profile: '角色：苏晚' }), node('c', 'character')],
      [edge('e1', 'p', 'c', 'text', 'prompt', 'prompt')],
    );
    expect(validateBoard(withUpstream, ctx).filter((issue) => issue.code === 'PROMPT_EMPTY')).toEqual([]);
  });
});

describe('视频与画质增强的连线', () => {
  it('视频可以连到画质增强节点', () => {
    const doc = makeDoc(
      [videoNode('v'), node('u', 'upscale')],
      [edge('e1', 'v', 'u', 'video', 'source', 'reference_video')],
    );
    const issues = validateBoard(doc, ctx);
    expect(issues.filter((issue) => issue.severity === 'error')).toEqual([]);
  });

  it('画质增强节点必须接一条视频', () => {
    const doc = makeDoc([node('u', 'upscale')], []);
    expectError(validateBoard(doc, ctx), 'GRAPH_REQUIRED_INPUT');
  });

  it('视频不能连到图片类输入', () => {
    const doc = makeDoc(
      [videoNode('v'), node('i', 'image')],
      [edge('e1', 'v', 'i', 'video', 'references', 'reference_image')],
    );
    expectError(validateBoard(doc, ctx), 'GRAPH_TYPE_MISMATCH');
  });
});
