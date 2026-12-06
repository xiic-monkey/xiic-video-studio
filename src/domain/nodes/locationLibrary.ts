/**
 * 主体库里的地点主体。
 *
 * 生产线的主体库本来就支持 kind = location（地点），
 * 只是没有 AI 入口去建它。这里的写入逻辑把两个画布节点的产物
 * 变成「地点主体 + 它的一串版本」：
 *
 * - 环境拆解节点 → 每个地点建一个主体，第一个版本是这个地点本身；
 * - 环境变体节点 → 给同一个地点追加一个新版本（夜晚、雨、破败……）。
 *
 * 版本是不可变的：写入只追加版本，不改旧版本。
 * 所以「早晚、阴晴、新旧」这些环境状态天然就是这个地点的一串版本，
 * 镜头绑定到具体版本，跨镜头的连续性才有依据。
 */

/** 地点主体在生产线里的类型。 */
export const LOCATION_SUBJECT_KIND = 'location';

import {
  subjectCurrentVersion, subjectName, writeSubjectVersion,
  type SubjectEntityRef, type SubjectWriteDeps, type SubjectWriteResult,
} from './subjectWrite';

/** 主体实体（只取写回需要的字段）。 */
export type { SubjectEntityRef } from './subjectWrite';

/** 写主体库要用的外部能力，注入进来才方便测试。 */
export type { SubjectWriteDeps as LocationWriteDeps } from './subjectWrite';

/** 一次写入的结果。 */
export type { SubjectWriteResult as LocationWriteResult } from './subjectWrite';

/** 主体名与当前版本序号：共享原语里的那一份。 */
export { subjectCurrentVersion, subjectName };

/** 本文件内部用的别名。 */
type LocationWriteDeps = SubjectWriteDeps;
type LocationWriteResult = SubjectWriteResult;

/** 按名字找地点主体。 */
export function findLocationSubject(subjects: readonly SubjectEntityRef[], name: string): SubjectEntityRef | undefined {
  const target = name.trim();
  if (!target) return undefined;
  return subjects.find((subject) => String(subject.payload.kind ?? '') === LOCATION_SUBJECT_KIND && subjectName(subject) === target);
}

/**
 * 把一段环境描述写成一个地点主体的版本。
 *
 * 地点不存在就建一个（v1），存在就追加下一个版本。
 * 描述为空直接拒绝：主体库里出现一个没有描述的地点，
 * 等于给后面的镜头绑定留了一个坑。
 */
export async function writeLocationVersion(
  deps: LocationWriteDeps,
  projectId: string,
  name: string,
  descriptor: string,
): Promise<LocationWriteResult> {
  const locationName = name.trim();
  if (!locationName) throw new Error('缺少地点名：先填地点名，再写入主体库。');
  if (!descriptor.trim()) throw new Error('还没有环境描述：先运行一次或手写，再写入主体库。');
  return writeSubjectVersion(deps, projectId, {
    name: locationName,
    kind: LOCATION_SUBJECT_KIND,
    descriptor,
  }, findLocationSubject);
}

/** 一个地点已写入主体库的状态。 */
export interface WrittenLocation {
  id: string;
  descriptor: string;
}

/** 批量写入的结果。 */
export interface LocationBatchResult {
  /** 与传入地点同序的主体 id；跳过的地点沿用上次的 id。 */
  subjectIds: string[];
  /** 新建的地点数。 */
  created: number;
  /** 追加了版本的地点数。 */
  updated: number;
  /** 内容没变、没动的地点数。 */
  skipped: number;
  /** 更新后的已写入状态。 */
  written: Record<string, WrittenLocation>;
}

/**
 * 把环境档案里的所有地点写进主体库。
 *
 * 内容没变的地点跳过：版本是不可变的，
 * 重复写同一个描述只会让主体库里多出一条一模一样的版本。
 */
export async function writeLocationProfileToLibrary(
  deps: LocationWriteDeps,
  projectId: string,
  locations: ReadonlyArray<{ name: string; description: string }>,
  written: Record<string, WrittenLocation>,
): Promise<LocationBatchResult> {
  const subjectIds: string[] = [];
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const nextWritten: Record<string, WrittenLocation> = { ...written };
  for (const location of locations) {
    const name = location.name.trim();
    const descriptor = location.description.trim();
    if (!name || !descriptor) {
      subjectIds.push('');
      continue;
    }
    const previous = nextWritten[name];
    if (previous && previous.descriptor === descriptor) {
      subjectIds.push(previous.id);
      skipped += 1;
      continue;
    }
    const result = await writeLocationVersion(deps, projectId, name, descriptor);
    subjectIds.push(result.subjectId);
    nextWritten[name] = { id: result.subjectId, descriptor };
    if (result.created) created += 1;
    else updated += 1;
  }
  return { subjectIds, created, updated, skipped, written: nextWritten };
}

/**
 * 把一个环境变体写进主体库。
 *
 * 变体是同一个地点的新状态，所以是追加一个版本；
 * 描述没变就跳过，避免同一条描述被反复追加。
 */
export async function writeLocationVariantToLibrary(
  deps: LocationWriteDeps,
  projectId: string,
  locationName: string,
  descriptor: string,
  written: { id: string; descriptor: string } | undefined,
): Promise<{ subjectId: string; created: boolean; skipped: boolean }> {
  const name = locationName.trim();
  const text = descriptor.trim();
  if (!name) throw new Error('缺少地点名：先填地点名，再写入主体库。');
  if (!text) throw new Error('还没有变体描述：先运行一次或手写，再写入主体库。');
  if (written && written.descriptor === text) return { subjectId: written.id, created: false, skipped: true };
  const result = await writeLocationVersion(deps, projectId, name, text);
  return { subjectId: result.subjectId, created: result.created, skipped: false };
}
