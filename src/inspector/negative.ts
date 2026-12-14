/**
 * 负向提示的合并。
 *
 * 负向预设是「快捷填充」不是「设置」：用户自己写过的约束不能被点一下就抹掉。
 * 所以是追加，去重，顺序保持「先写的在前」。
 */

/**
 * 按逗号切分成一条条约束。
 *
 * 只切「，」和「,」，不切「、」：顿号是同一条约束内部的枚举
 * （「文字、水印、字幕」是一条），逗号才是多条约束的分隔
 * （composedNegative 也用「，」连接各部分）。
 */
function split(text: string): string[] {
  return text.split(/[，,]/).map((item) => item.trim()).filter(Boolean);
}

/**
 * 把预设的负向接到已有的负向后面。
 *
 * - 已有的项保留在前（用户手写的优先）；
 * - 预设里的项接在后面；
 * - 两边都有的不重复加（用户重复点同一个预设不会堆成两遍）。
 *
 * 顿号不动：「文字、水印、字幕」是同一条约束，整体保留。
 */
export function mergeNegative(current: string, preset: string): string {
  const merged = split(current);
  for (const item of split(preset)) {
    if (!merged.includes(item)) merged.push(item);
  }
  return merged.join('，');
}
