import { describe, expect, it } from 'vitest';
import { newShotBinding, previewShotReplacement, readShotBindings, setShotBinding, shotBindingsPayload, shotSpecHash } from './shots';
describe('shot replacement', () => { it('asks for confirmation when retake is shorter', () => { const result = previewShotReplacement({ id: 'c', assetId: 'old', sourceInTicks: 0, sourceOutTicks: 100, }, { adoptionId: 'a', shotId: 's', slot: 'video', assetId: 'new', specHash: 'h', adoptedAt: '' }, { durationTicks: 50 }); expect(result.requiresConfirmation).toBe(true); expect(result.canKeepOut).toBe(false); }); });

describe('shot specification hash', () => {
  it('stays stable for same specification and changes when production inputs change', () => {
    const shot = { title: '相遇', action: '推门', dialogue: '你好', durationMs: 3000, bindings: [{ subjectId: 'hero', version: 2 }], revision: 1, review: 'draft', selected: {} };
    expect(shotSpecHash(shot)).toBe(shotSpecHash({ ...shot, revision: 9, review: 'approved', selected: { video: { assetId: 'asset-1' } } }));
    expect(shotSpecHash(shot)).not.toBe(shotSpecHash({ ...shot, action: '转身' }));
    expect(shotSpecHash(shot)).not.toBe(shotSpecHash({ ...shot, bindings: [{ subjectId: 'hero', version: 3 }] }));
  });
});

describe('shot subject bindings', () => {
  it('reads every binding: 角色、地点、道具可以并存', () => {
    const bindings = readShotBindings({ bindings: [
      { bindingId: 'shot-1:hero', subjectId: 'hero', version: 2 },
      { bindingId: 'shot-1:room', subjectId: 'room', version: 1 },
    ] });
    expect(bindings).toEqual([
      { bindingId: 'shot-1:hero', subjectId: 'hero', version: 2 },
      { bindingId: 'shot-1:room', subjectId: 'room', version: 1 },
    ]);
  });

  it('drops broken entries instead of blocking the whole shot', () => {
    expect(readShotBindings({ bindings: [null, { version: 1 }, { subjectId: 'hero', version: 0 }] })).toEqual([
      { bindingId: 'hero', subjectId: 'hero', version: 1 },
    ]);
    expect(readShotBindings({})).toEqual([]);
  });

  it('replaces the binding of the same subject instead of duplicating it', () => {
    const next = setShotBinding([{ bindingId: 'hero', subjectId: 'hero', version: 1 }], 'hero', 'hero', 3);
    expect(next).toEqual([{ bindingId: 'hero', subjectId: 'hero', version: 3 }]);
  });

  it('keeps other subjects when one is changed', () => {
    const next = setShotBinding([
      { bindingId: 'hero', subjectId: 'hero', version: 1 },
      { bindingId: 'room', subjectId: 'room', version: 1 },
    ], 'room', 'room', 2);
    expect(next.map((item) => [item.subjectId, item.version])).toEqual([['hero', 1], ['room', 2]]);
  });

  it('swaps the subject of one row without touching the others', () => {
    const next = setShotBinding([
      { bindingId: 'hero', subjectId: 'hero', version: 1 },
      { bindingId: 'room', subjectId: 'room', version: 1 },
    ], 'hero', 'room', 1);
    expect(next.map((item) => item.subjectId)).toEqual(['room']);
  });

  it('removes a binding when the subject is cleared', () => {
    const next = setShotBinding([{ bindingId: 'hero', subjectId: 'hero', version: 1 }], 'hero', '', 1);
    expect(next).toEqual([]);
  });
});

describe('new shot binding', () => {
  it('gives every new row a unique id: 用行数当 id 会在删行之后撞号', () => {
    const first = newShotBinding();
    const second = newShotBinding();
    expect(first.bindingId).not.toBe(second.bindingId);
    expect(first.subjectId).toBe('');
    expect(first.version).toBe(1);
  });
});

describe('shot binding payload', () => {
  it('drops rows whose subject was never picked: 后端会因为找不到主体而整条保存失败', () => {
    expect(shotBindingsPayload('shot-1', [
      { bindingId: 'new-1', subjectId: '', version: 1 },
      { bindingId: 'hero', subjectId: 'hero', version: 2 },
    ])).toEqual([{ bindingId: 'shot-1:hero', subjectId: 'hero', version: 2 }]);
  });

  it('writes one entry per bound subject', () => {
    expect(shotBindingsPayload('shot-1', [
      { bindingId: 'hero', subjectId: 'hero', version: 1 },
      { bindingId: 'room', subjectId: 'room', version: 3 },
    ])).toEqual([
      { bindingId: 'shot-1:hero', subjectId: 'hero', version: 1 },
      { bindingId: 'shot-1:room', subjectId: 'room', version: 3 },
    ]);
  });
});
