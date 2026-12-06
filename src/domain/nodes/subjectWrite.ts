/**
 * 主体写入的公共原语。
 *
 * 角色（characterLibrary.ts）与地点（locationLibrary.ts）都要做同一件事：
 * 主体不存在就建一个（v1），存在就追加下一个版本。
 * 这套「建一条主体 / 追加一个版本」的动作只写一次，
 * 两个入口各自决定「什么算同一条主体」——
 * 地点按名字归并，角色按名字或别名归并。
 */

/** 主体实体（只取写回需要的字段）。 */
export interface SubjectEntityRef {
  id: string;
  revision: number;
  payload: Record<string, unknown>;
}

/** 写主体库要用的外部能力，注入进来才方便测试。 */
export interface SubjectWriteDeps {
  listSubjects(projectId: string): Promise<SubjectEntityRef[]>;
  applyChange(projectId: string, changeId: string, expectedRevisions: Record<string, number>, operations: unknown[]): Promise<unknown>;
}

/** 一次写入的结果。 */
export interface SubjectWriteResult {
  /** 写进主体库的主体 id。 */
  subjectId: string;
  /** 这次是新建主体，还是给已有主体追加了一个版本。 */
  created: boolean;
  /** 追加到的版本序号。 */
  ordinal: number;
}

/** 主体名。 */
export function subjectName(subject: SubjectEntityRef): string {
  const name = subject.payload.name;
  return typeof name === 'string' ? name.trim() : '';
}

/** 主体当前版本序号。 */
export function subjectCurrentVersion(subject: SubjectEntityRef): number {
  const value = Number(subject.payload.currentVersion ?? 1);
  return Number.isFinite(value) && value >= 1 ? value : 1;
}

/** 主体的别名。 */
export function subjectAliases(subject: SubjectEntityRef): string[] {
  const raw = subject.payload.aliases;
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
}

/** 一条主体要写进库里的内容。 */
export interface SubjectVersionInput {
  /** 主体名。 */
  name: string;
  /** 主体类型：character / location / prop。 */
  kind: string;
  /** 这一版的身份描述。 */
  descriptor: string;
  /** 别名（可选）。 */
  aliases?: string[];
}

/** 决定「哪一条已有主体算同一条」的判据。 */
export type SubjectMatcher = (subjects: readonly SubjectEntityRef[], name: string) => SubjectEntityRef | undefined;

/**
 * 把一段描述写成一个主体的版本。
 *
 * 主体不存在就建一个（v1），存在就追加下一个版本。
 * 描述为空直接拒绝：主体库里出现一个没有描述的主体，
 * 等于给后面的镜头绑定留了一个坑。
 */
export async function writeSubjectVersion(
  deps: SubjectWriteDeps,
  projectId: string,
  input: SubjectVersionInput,
  match: SubjectMatcher,
): Promise<SubjectWriteResult> {
  const name = input.name.trim();
  const descriptor = input.descriptor.trim();
  if (!name) throw new Error('缺少主体名：先填主体名，再写入主体库。');
  if (!descriptor) throw new Error('还没有身份描述：先运行一次或手写，再写入主体库。');
  const aliases = (input.aliases ?? []).map((item) => item.trim()).filter(Boolean);
  const subjects = await deps.listSubjects(projectId);
  const existing = match(subjects, name);
  if (!existing) {
    const id = `subject_${crypto.randomUUID()}`;
    await deps.applyChange(projectId, crypto.randomUUID(), { [id]: 0 }, [{
      id,
      kind: 'subject',
      op: 'createSubjectVersion',
      payload: {
        name,
        kind: input.kind,
        aliases,
        version: { ordinal: 1, descriptor, references: [] },
      },
    }]);
    return { subjectId: id, created: true, ordinal: 1 };
  }
  const ordinal = subjectCurrentVersion(existing) + 1;
  await deps.applyChange(projectId, crypto.randomUUID(), { [existing.id]: existing.revision }, [{
    id: existing.id,
    kind: 'subject',
    op: 'createSubjectVersion',
    payload: {
      ...existing.payload,
      name,
      kind: input.kind,
      // 别名只增不减：别名是跨章识别同一个人的线索，
      // 少一条只是匹配差一点，删掉一条会让以前能认出来的人认不出来。
      aliases: [...new Set([...subjectAliases(existing), ...aliases])],
      version: { ordinal, descriptor, references: [] },
    },
  }]);
  return { subjectId: existing.id, created: false, ordinal };
}
