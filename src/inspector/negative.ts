/**
 * 负向提示的合并。
 *
 * 负向预设是「快捷填充」不是「设置」：用户自己写过的约束不能被点一下就抹掉。
 * 所以是追加，去重，顺序保持「先写的在前」。
 */

/**
 * 把负向文本拆成「分句 → 条目」。
 *
 * 逗号（中英文）靠分句，顿号是分句内的枚举（「文字、水印、字幕」）。
 * 去重必须拆到顿号这一层，否则节点已有「文字、水印」时再点预设，
 * 会把整条「文字、水印、字幕…」再追加一遍。
 */
function clauses(text: string): string[][] {
  return text
    .split(/[，,]/)
    .map((clause) => clause.split('、').map((item) => item.trim()).filter(Boolean))
    .filter((tokens) => tokens.length > 0);
}

/**
 * 把预设的负向接到已有的负向后面。
 *
 * - 已有的项保留在前（用户手写的优先）；
 * - 预设里的项接在后面；
 * - 两边都有的不重复加（用户重复点同一个预设不会堆成两遍）；
 * - 没有任何新增项时原样返回，保留用户原有格式。
 */
export function mergeNegative(current: string, preset: string): string {
  const currentClauses = clauses(current);
  const seen = new Set(currentClauses.flat());
  const additions: string[] = [];
  for (const tokens of clauses(preset)) {
    for (const token of tokens) {
      if (seen.has(token)) continue;
      seen.add(token);
      additions.push(token);
    }
  }
  if (!additions.length) return current;
  const parts = currentClauses.map((tokens) => tokens.join('、'));
  parts.push(additions.join('、'));
  return parts.join('，');
}
