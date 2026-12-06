import { describe, expect, it } from 'vitest';
import {
  findCharacterSubject, writeCharacterProfileToLibrary, writeCharacterVersion,
  type SubjectEntityRef,
} from './characterLibrary';

function subject(id: string, name: string, kind = 'character', currentVersion = 1, aliases: string[] = []): SubjectEntityRef {
  return { id, revision: currentVersion, payload: { name, kind, currentVersion, aliases } };
}

function deps(subjects: SubjectEntityRef[]) {
  const applied: unknown[] = [];
  return {
    applied,
    deps: {
      listSubjects: async () => subjects,
      applyChange: async (_projectId: string, _changeId: string, _expected: Record<string, number>, operations: unknown[]) => {
        applied.push(...operations);
      },
    },
  };
}

describe('角色档案进主体库', () => {
  it('新建角色主体并写入第一版', async () => {
    const { applied, deps: d } = deps([]);
    const result = await writeCharacterVersion(d, 'p1', '苏晚', '冷静的摄影师，右眼下有疤');
    expect(result).toMatchObject({ created: true, ordinal: 1 });
    expect(applied[0]).toMatchObject({
      kind: 'subject',
      op: 'createSubjectVersion',
      payload: { name: '苏晚', kind: 'character', version: { ordinal: 1, descriptor: '冷静的摄影师，右眼下有疤' } },
    });
  });

  it('同名角色追加一个新版本，不新建第二条主体', async () => {
    const { applied, deps: d } = deps([subject('s1', '苏晚', 'character', 2)]);
    const result = await writeCharacterVersion(d, 'p1', '苏晚', '雨夜里的苏晚');
    expect(result).toMatchObject({ subjectId: 's1', created: false, ordinal: 3 });
    expect(applied[0]).toMatchObject({ id: 's1', payload: { version: { ordinal: 3, descriptor: '雨夜里的苏晚' } } });
  });

  it('别名能匹配到同一个角色', async () => {
    const { deps: d } = deps([subject('s1', '苏晚', 'character', 1, ['小苏'])]);
    const result = await writeCharacterVersion(d, 'p1', '小苏', '还是那个苏晚');
    expect(result).toMatchObject({ subjectId: 's1', created: false, ordinal: 2 });
  });

  it('同名但不同类型的主体不会被当成角色：地点不归角色管', async () => {
    const { deps: d } = deps([subject('s1', '苏晚', 'location')]);
    const result = await writeCharacterVersion(d, 'p1', '苏晚', '摄影师');
    expect(result.created).toBe(true);
  });

  it('别名只增不减：删掉一条会让以前能认出来的人认不出来', async () => {
    const { applied, deps: d } = deps([subject('s1', '苏晚', 'character', 1, ['小苏'])]);
    await writeCharacterVersion(d, 'p1', '苏晚', '档案', ['摄影师']);
    const payload = (applied[0] as { payload: { aliases: string[] } }).payload;
    expect(payload.aliases).toEqual(['小苏', '摄影师']);
  });

  it('拒绝没有名字或没有档案的写入', async () => {
    const { deps: d } = deps([]);
    await expect(writeCharacterVersion(d, 'p1', '', '档案')).rejects.toThrow('角色名');
    await expect(writeCharacterVersion(d, 'p1', '苏晚', '  ')).rejects.toThrow('角色档案');
  });

  it('找角色主体只在角色类型里找', () => {
    const subjects = [subject('s1', '苏晚'), subject('s2', '苏晚', 'location'), subject('s3', '林夏')];
    expect(findCharacterSubject(subjects, '苏晚')?.id).toBe('s1');
    expect(findCharacterSubject(subjects, '不存在')).toBeUndefined();
    expect(findCharacterSubject(subjects, '  ')).toBeUndefined();
  });

  it('档案没变就跳过：版本不可变，重复写只会多一条一模一样的版本', async () => {
    const { applied, deps: d } = deps([subject('s1', '苏晚')]);
    const result = await writeCharacterProfileToLibrary(d, 'p1', { name: '苏晚', descriptor: '冷静的摄影师' }, {
      苏晚: { id: 's1', descriptor: '冷静的摄影师' },
    });
    expect(result.skipped).toBe(true);
    expect(applied).toHaveLength(0);
  });

  it('档案变了就写成新版本，并记住写进主体库的是哪一条', async () => {
    const { applied, deps: d } = deps([subject('s1', '苏晚')]);
    const result = await writeCharacterProfileToLibrary(d, 'p1', { name: '苏晚', descriptor: '雨夜里的苏晚' }, {
      苏晚: { id: 's1', descriptor: '冷静的摄影师' },
    });
    expect(result).toMatchObject({ subjectId: 's1', created: false, updated: true, skipped: false });
    expect(result.written.苏晚).toEqual({ id: 's1', descriptor: '雨夜里的苏晚' });
    expect(applied[0]).toMatchObject({ id: 's1', payload: { version: { ordinal: 2, descriptor: '雨夜里的苏晚' } } });
  });

  it('第一次写入时新建主体并记住 id', async () => {
    const { deps: d } = deps([]);
    const result = await writeCharacterProfileToLibrary(d, 'p1', { name: '苏晚', descriptor: '摄影师', aliases: ['小苏'] }, {});
    expect(result.created).toBe(true);
    expect(result.written.苏晚.id).toBe(result.subjectId);
  });
});
