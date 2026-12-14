import { Lock, Unlock } from 'lucide-react';
import type { BoardNode } from '../domain/types';
import type { PromptSnapshot } from '../domain/types';
import { InspectorSection } from './InspectorSection';

interface PromptSectionProps {
  node: BoardNode;
  preview: PromptSnapshot;
  /** 模型允许的最大提示词字数；没有上限时为 undefined。 */
  limit?: number;
  onToggleLock(): void;
}

/**
 * Inspector 的「提示词预览」段。
 *
 * 锁定/解锁会把当前预览写回节点，覆盖自动拼装的提示词，
 * 所以这是个有副作用的动作，单独成文件以便看清它的边界。
 */
export function PromptSection({ node, preview, limit, onToggleLock }: PromptSectionProps) {
  /*
   * 字数口径要和运行时的拦截一致：后端把负向约束并进正向提示词一起发出去
   * （「避免出现：…」），所以上限算的是「正向 + 负向」。
   * 这里只算正向的话，用户看到的预算会偏小，真跑起来却被拦下。
   */
  const positive = [...preview.text].length;
  const negative = [...(preview.negative ?? '')].length;
  const length = positive + negative;
  const over = limit !== undefined && length > limit;
  // node.data 是 Record<string, unknown>：取出来先转成布尔再用。
  const locked = Boolean(node.data.promptLocked);

  return (
    <InspectorSection
      title="提示词预览"
      aside={(
        <button type="button" className="inspector-link" onClick={onToggleLock}>
          {locked ? <><Unlock size={11} /> 解锁</> : <><Lock size={11} /> 锁定</>}
        </button>
      )}
    >
      <p className="prompt-preview">{preview.text || '（空）'}</p>
      {/*
        锁定时提示词已冻结：风格槽位改了也不会进提示词，
        但缓存键会跟着变（判过期），用户会看到「改了没反应」。
        这里说清楚，免得他以为坏了。
      */}
      {locked && (
        <p className="inspector-note">提示词已锁定：风格槽位的改动不会进入提示词，解锁后才会生效。</p>
      )}
      {preview.negative && <p className="inspector-note">负向：{preview.negative}</p>}
      {!!preview.segments.length && (
        <div className="prompt-segments">
          {preview.segments.map((segment, index) => (
            <span key={`${segment.key}-${index}`} title={segment.text}>{segment.label}</span>
          ))}
        </div>
      )}
      {/*
        字数预算：风格与槽位拼进来之后提示词会明显变长，
        撞上限时运行会被 prepare 拦下（PARAM_PROMPT_TOO_LONG），这里提前说。
        还剩多少字直接写出来：用户要知道还能不能再加一段镜头描述。
      */}
      <p className={`prompt-budget ${over ? 'over' : ''}`}>
        {length} 字{limit !== undefined ? ` / 上限 ${limit}` : ''}
        {negative > 0 ? `（含负向 ${negative} 字）` : ''}
        {limit !== undefined ? (over ? `，已超 ${length - limit} 字` : `，还能再写 ${limit - length} 字`) : ''}
      </p>
      {!!preview.missingVariables?.length && (
        <p className="inspector-warning">缺少变量：{preview.missingVariables.join('、')}</p>
      )}
    </InspectorSection>
  );
}
