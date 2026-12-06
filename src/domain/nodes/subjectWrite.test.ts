import { describe, expect, it } from 'vitest';
import {
  subjectAliases, subjectCurrentVersion, subjectName, writeSubjectVersion,
  type SubjectEntityRef,
} from './subjectWrite';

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

/** 只按名字精确匹配的判据。 */
const byName = (subjects: readonly SubjectEntityRef[], name: string) =>
  subjects.find((item) => item.payload.name === name);

describe('主体写入原语', () => {
  it('主体不存在时新建一个，第一版是这条描述', async () => {
    const { applied, deps: d } = deps([]);
    const result = await writeSubjectVersion(d, 'p1', { name: '暗房', kind: 'location', descriptor: '地下室，只有红灯' }, byName);
    expect(result).toMatchObject({ created: true, ordinal: 1 });
    expect(applied[0]).toMatchObject({
      kind: 'subject',
      op: 'createSubjectVersion',
      payload: { name: '暗房', kind: 'location', version: { ordinal: 1, descriptor: '地下室，只有红灯' } },
    });
  });

  it('主体已存在时追加一个版本，不新建第二条', async () => {
    const { applied, deps: d } = deps([subject('s1', '暗房', 'location', 2)]);
    const result = await writeSubjectVersion(d, 'p1', { name: '暗房', kind: 'location', descriptor: '雨夜的暗房' }, byName);
    expect(result).toMatchObject({ subjectId: 's1', created: false, ordinal: 3 });
    expect(applied[0]).toMatchObject({ id: 's1', payload: { version: { ordinal: 3, descriptor: '雨夜的暗房' } } });
  });

  it('别名只增不减', async () => {
    const { applied, deps: d } = deps([subject('s1', '苏晚', 'character', 1, ['小苏'])]);
    await writeSubjectVersion(d, 'p1', { name: '苏晚', kind: 'character', descriptor: '档案', aliases: ['摄影师'] }, byName);
    const payload = (applied[0] as { payload: { aliases: string[] } }).payload;
    expect(payload.aliases).toEqual(['小苏', '摄影师']);
  });

  it('同名别名重复时只留一份', async () => {
    const { applied, deps: d } = deps([subject('s1', '苏晚', 'character', 1, ['小苏'])]);
    await writeSubjectVersion(d, 'p1', { name: '苏晚', kind: 'character', descriptor: '档案', aliases: ['小苏'] }, byName);
    const payload = (applied[0] as { payload: { aliases: string[] } }).payload;
    expect(payload.aliases).toEqual(['小苏']);
  });

  it('拒绝没有名字或没有描述的写入', async () => {
    const { deps: d } = deps([]);
    await expect(writeSubjectVersion(d, 'p1', { name: '', kind: 'character', descriptor: '档案' }, byName)).rejects.toThrow('主体名');
    await expect(writeSubjectVersion(d, 'p1', { name: '苏晚', kind: 'character', descriptor: '  ' }, byName)).rejects.toThrow('身份描述');
  });

  it('读主体名、版本序号与别名', () => {
    const item = subject('s1', ' 苏晚 ', 'character', 3, ['小苏', ' ']);
    expect(subjectName(item)).toBe('苏晚');
    expect(subjectCurrentVersion(item)).toBe(3);
    expect(subjectAliases(item)).toEqual(['小苏']);
    // 版本序号非法时退回 1。
    expect(subjectCurrentVersion({ id: 'x', revision: 1, payload: { currentVersion: 0 } })).toBe(1);
    expect(subjectCurrentVersion({ id: 'x', revision: 1, payload: {} })).toBe(1);
  });
});
