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
  const length = [...preview.text].length;
  const over = limit !== undefined && length > limit;

  return (
    <InspectorSection
      title="提示词预览"
      aside={(
        <button type="button" className="inspector-link" onClick={onToggleLock}>
          {node.data.promptLocked ? <><Unlock size={11} /> 解锁</> : <><Lock size={11} /> 锁定</>}
        </button>
      )}
    >
      <p className="prompt-preview">{preview.text || '（空）'}</p>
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
      */}
      <p className={`prompt-budget ${over ? 'over' : ''}`}>
        {length} 字{limit !== undefined ? ` / 上限 ${limit}` : ''}
      </p>
      {!!preview.missingVariables?.length && (
        <p className="inspector-warning">缺少变量：{preview.missingVariables.join('、')}</p>
      )}
    </InspectorSection>
  );
}
