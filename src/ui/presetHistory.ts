/**
 * 最近用过的槽位预设。
 *
 * 存在 localStorage 而不是数据库：这是一次性的界面偏好，
 * 不是工程数据，不该跟着项目导出走，也不该在换设备后失效不了。
 *
 * 为什么需要它：目录有 148 条，用户回头往往还是用那几个
 * （这部片子固定的题材、光线、镜头），置顶一排比重新搜省事。
 */

const KEY = 'frameforge.recentPresets';
const LIMIT = 12;

/** 读最近用过的预设 id，最新的在前。读不到就当没有。 */
export function readRecentPresetIds(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, LIMIT);
  } catch {
    // 隐私模式或存储不可用：只是少了个「最近用过」，不该阻断主流程。
    return [];
  }
}

/** 记一次「用过这个预设」，把它挪到最前面。 */
export function notePresetUsed(id: string): void {
  try {
    const next = [id, ...readRecentPresetIds().filter((item) => item !== id)].slice(0, LIMIT);
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // 同上：记不上就算了。
  }
}
