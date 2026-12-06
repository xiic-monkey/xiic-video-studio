/**
 * 角色档案进主体库。
 *
 * 生产线的主体库本来就支持 kind = character（角色），
 * 只是没有 AI 入口去建它。这里的写入逻辑把角色拆解节点的产物
 * 变成「一条角色主体 + 它的一串版本」：
 *
 * - 角色拆解节点 → 建一个角色主体，第一个版本是这份档案；
 * - 同一角色再次写入 → 给这条主体追加一个新版本。
 *
 * 与环境（locationLibrary.ts）的差别只有一处，但那一处很要紧：
 * **角色不能按名字归并。**
 * 两个人可能同名（张伟和张伟），地点不会。
 * 所以这里按「档案里的角色名 + 主体已有的名字或别名」精确匹配，
 * 匹配不到就新建 —— 宁可多建一条，也不把两个人的档案混成一条。
 * 跨章归并是另一件事，要人工确认才能做。
 */

/** 角色主体在生产线里的类型。 */
export const CHARACTER_SUBJECT_KIND = 'character';

import {
  subjectAliases, subjectName, writeSubjectVersion,
  type SubjectEntityRef, type SubjectWriteDeps,
} from './subjectWrite';

/** 主体实体（只取写回需要的字段）。 */
export type { SubjectEntityRef } from './subjectWrite';

/** 写主体库要用的外部能力，注入进来才方便测试。 */
export type { SubjectWriteDeps as CharacterWriteDeps } from './subjectWrite';

/** 本文件内部用的别名。 */
type CharacterWriteDeps = SubjectWriteDeps;

export interface CharacterWriteResult {
  /** 写进主体库的角色主体 id。 */
  subjectId: string;
  /** 这次是新建角色主体，还是给已有角色追加了一个版本。 */
  created: boolean;
  /** 追加到的版本序号。 */
  ordinal: number;
}

/**
 * 找一个角色主体。
 *
 * 只在角色类型里找，并且名字或别名要精确等于这个名字。
 * 找不到就返回 undefined —— 调用方据此新建，而不是随便挑一条同名的。
 */
export function findCharacterSubject(subjects: readonly SubjectEntityRef[], name: string): SubjectEntityRef | undefined {
  const target = name.trim();
  if (!target) return undefined;
  return subjects.find((subject) =>
    String(subject.payload.kind ?? '') === CHARACTER_SUBJECT_KIND
    && (subjectName(subject) === target || subjectAliases(subject).includes(target)));
}

/**
 * 把一份角色档案写成一个角色主体的版本。
 *
 * 主体不存在就建一个（v1），存在就追加下一个版本。
 * 描述为空直接拒绝：主体库里出现一个没有描述的角色，
 * 等于给后面的镜头绑定留了一个坑。
 */
export async function writeCharacterVersion(
  deps: CharacterWriteDeps,
  projectId: string,
  name: string,
  descriptor: string,
  aliases: string[] = [],
): Promise<CharacterWriteResult> {
  const characterName = name.trim();
  if (!characterName) throw new Error('缺少角色名：先在节点上填角色名，再写入主体库。');
  if (!descriptor.trim()) throw new Error('还没有角色档案：先运行一次或手写，再写入主体库。');
  return writeSubjectVersion(deps, projectId, {
    name: characterName,
    kind: CHARACTER_SUBJECT_KIND,
    descriptor,
    aliases,
  }, findCharacterSubject);
}

/**
 * 一个角色已写入主体库的状态。
 */
export interface WrittenCharacter {
  id: string;
  descriptor: string;
}

/**
 * 把角色档案写进主体库。
 *
 * 内容没变就跳过：版本是不可变的，
 * 重复写同一份描述只会让主体库里多出一条一模一样的版本。
 */
export async function writeCharacterProfileToLibrary(
  deps: CharacterWriteDeps,
  projectId: string,
  character: { name: string; descriptor: string; aliases?: string[] },
  written: Record<string, WrittenCharacter>,
): Promise<{ subjectId: string; created: boolean; updated: boolean; skipped: boolean; written: Record<string, WrittenCharacter> }> {
  const name = character.name.trim();
  const descriptor = character.descriptor.trim();
  if (!name) throw new Error('缺少角色名：先在节点上填角色名，再写入主体库。');
  if (!descriptor) throw new Error('还没有角色档案：先运行一次或手写，再写入主体库。');
  const nextWritten = { ...written };
  const previous = nextWritten[name];
  if (previous && previous.descriptor === descriptor) {
    return { subjectId: previous.id, created: false, updated: false, skipped: true, written: nextWritten };
  }
  const result = await writeCharacterVersion(deps, projectId, name, descriptor, character.aliases ?? []);
  nextWritten[name] = { id: result.subjectId, descriptor };
  return {
    subjectId: result.subjectId,
    created: result.created,
    updated: !result.created,
    skipped: false,
    written: nextWritten,
  };
}
