import { describe, expect, it } from 'vitest';
import { createNode } from './definitions';
import { makeDoc, edge, node } from '../graph/testFixtures';
import { referenceIdsOf, resolveSheetSpec, splitLayoutFor, viewsOf } from './sheet';

describe('拆帧与参考图', () => {
  it('按节点类型给出拆帧版式', () => {
    const character = createNode('character', { x: 0, y: 0 });
    expect(splitLayoutFor(character)).toBe('landscape');
    const portrait = createNode('character', { x: 0, y: 0 }, { layout: 'portrait' });
    expect(splitLayoutFor(portrait)).toBe('portrait');
    const grid = createNode('storyboard', { x: 0, y: 0 }, { grid: '4x4' });
    expect(splitLayoutFor(grid)).toBe('4x4');
    const turn = createNode('turnaround', { x: 0, y: 0 }, { steps: 16 });
    expect(splitLayoutFor(turn)).toBe('strip:16');
    expect(splitLayoutFor(createNode('text', { x: 0, y: 0 }))).toBeUndefined();
  });

  it('读出节点上已拆出的视角与参考图', () => {
    const node = createNode('character', { x: 0, y: 0 }, {
      views: [{ view: 'front', label: '正面', assetId: 'asset_a' }],
      referenceAssetIds: ['asset_a', 'bad'],
    });
    expect(viewsOf(node)).toHaveLength(1);
    expect(referenceIdsOf(node)).toEqual(['asset_a', 'bad']);
    const empty = createNode('character', { x: 0, y: 0 });
    expect(viewsOf(empty)).toEqual([]);
    expect(referenceIdsOf(empty)).toEqual([]);
  });
});

describe('设定图版式解析', () => {
  it('换装稿默认跟随上游三视图的画幅与背景', () => {
    const doc = makeDoc(
      [node('c', 'character', { layout: 'landscape', background: 'gray' }), node('v', 'variant')],
      [edge('e1', 'c', 'v', 'image', 'references', 'reference_image')],
    );
    expect(resolveSheetSpec(doc, doc.nodes.v)).toEqual({ layout: 'landscape', background: 'gray' });
  });

  it('上游三视图换成竖版，换装稿也跟着换', () => {
    const doc = makeDoc(
      [node('c', 'character', { layout: 'portrait' }), node('v', 'variant')],
      [edge('e1', 'c', 'v', 'image', 'references', 'reference_image')],
    );
    expect(resolveSheetSpec(doc, doc.nodes.v).layout).toBe('portrait');
  });

  it('用户在换装节点上显式选了版式，就用自己的', () => {
    const doc = makeDoc(
      [node('c', 'character', { layout: 'landscape' }), node('v', 'variant', { layout: 'portrait' })],
      [edge('e1', 'c', 'v', 'image', 'references', 'reference_image')],
    );
    expect(resolveSheetSpec(doc, doc.nodes.v).layout).toBe('portrait');
  });

  it('没有上游三视图时按横版纯白处理', () => {
    const doc = makeDoc([node('v', 'variant')], []);
    expect(resolveSheetSpec(doc, doc.nodes.v)).toEqual({ layout: 'landscape', background: 'white' });
  });

  it('三视图用自己的版式', () => {
    const doc = makeDoc([node('c', 'character', { layout: 'portrait', background: 'gray' })], []);
    expect(resolveSheetSpec(doc, doc.nodes.c)).toEqual({ layout: 'portrait', background: 'gray' });
  });
});
