import { describe, expect, it } from 'vitest';
import { findLocationSubject, writeLocationProfileToLibrary, writeLocationVariantToLibrary, writeLocationVersion, type SubjectEntityRef } from './locationLibrary';

function subject(id: string, name: string, kind: string, currentVersion = 1): SubjectEntityRef {
  return { id, revision: currentVersion, payload: { name, kind, currentVersion } };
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

describe('location library', () => {
  it('creates a location subject with its first version', async () => {
    const { applied, deps: d } = deps([]);
    const result = await writeLocationVersion(d, 'p1', '暗房', '地下室，只有红灯');
    expect(result.created).toBe(true);
    expect(result.ordinal).toBe(1);
    expect(applied[0]).toMatchObject({
      kind: 'subject',
      op: 'createSubjectVersion',
      payload: { name: '暗房', kind: 'location', version: { ordinal: 1, descriptor: '地下室，只有红灯' } },
    });
  });

  it('appends a version to an existing location instead of creating a second subject', async () => {
    const existing = subject('s1', '暗房', 'location', 2);
    const { applied, deps: d } = deps([existing]);
    const result = await writeLocationVersion(d, 'p1', '暗房', '雨夜的暗房');
    expect(result).toMatchObject({ subjectId: 's1', created: false, ordinal: 3 });
    expect(applied[0]).toMatchObject({ id: 's1', op: 'createSubjectVersion', payload: { version: { ordinal: 3, descriptor: '雨夜的暗房' } } });
  });

  it('refuses to write without a name or a description', async () => {
    const { deps: d } = deps([]);
    await expect(writeLocationVersion(d, 'p1', '', '描述')).rejects.toThrow('地点名');
    await expect(writeLocationVersion(d, 'p1', '暗房', '   ')).rejects.toThrow('环境描述');
  });

  it('finds locations by name and ignores other kinds', () => {
    const subjects = [subject('s1', '暗房', 'location'), subject('s2', '暗房', 'character'), subject('s3', '街口', 'location')];
    expect(findLocationSubject(subjects, '暗房')?.id).toBe('s1');
    expect(findLocationSubject(subjects, '不存在的地点')).toBeUndefined();
  });

  it('writes every location of a profile and keeps the subject ids in order', async () => {
    const { applied, deps: d } = deps([]);
    const result = await writeLocationProfileToLibrary(d, 'p1', [
      { name: '暗房', description: '地下室，只有红灯' },
      { name: '街口', description: '雨后的十字路口' },
    ], {});
    expect(result.created).toBe(2);
    expect(result.subjectIds).toHaveLength(2);
    expect(applied).toHaveLength(2);
  });

  it('skips a location whose description did not change', async () => {
    const { applied, deps: d } = deps([subject('s1', '暗房', 'location', 1)]);
    const result = await writeLocationProfileToLibrary(d, 'p1', [{ name: '暗房', description: '地下室，只有红灯' }], {
      暗房: { id: 's1', descriptor: '地下室，只有红灯' },
    });
    expect(result.skipped).toBe(1);
    expect(result.created).toBe(0);
    expect(result.updated).toBe(0);
    expect(applied).toHaveLength(0);
  });

  it('writes a changed location as a new version of the same subject', async () => {
    const { applied, deps: d } = deps([subject('s1', '暗房', 'location', 1)]);
    const result = await writeLocationProfileToLibrary(d, 'p1', [{ name: '暗房', description: '雨夜的暗房' }], {
      暗房: { id: 's1', descriptor: '地下室，只有红灯' },
    });
    expect(result.updated).toBe(1);
    expect(result.subjectIds).toEqual(['s1']);
    expect(applied[0]).toMatchObject({ id: 's1', payload: { version: { ordinal: 2, descriptor: '雨夜的暗房' } } });
  });

  it('skips a variant whose description did not change', async () => {
    const { applied, deps: d } = deps([subject('s1', '暗房', 'location', 1)]);
    const result = await writeLocationVariantToLibrary(d, 'p1', '暗房', '雨夜的暗房', { id: 's1', descriptor: '雨夜的暗房' });
    expect(result.skipped).toBe(true);
    expect(applied).toHaveLength(0);
  });

  it('writes a variant as a new version of the same location', async () => {
    const { applied, deps: d } = deps([subject('s1', '暗房', 'location', 1)]);
    const result = await writeLocationVariantToLibrary(d, 'p1', '暗房', '雨夜的暗房', { id: 's1', descriptor: '地下室，只有红灯' });
    expect(result).toMatchObject({ subjectId: 's1', created: false, skipped: false });
    expect(applied[0]).toMatchObject({ id: 's1', payload: { version: { ordinal: 2, descriptor: '雨夜的暗房' } } });
  });
});
