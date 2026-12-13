import { Check } from 'lucide-react';
import { presetGroups, stylePacks, type StylePack } from '../domain/prompts/stylePresets';
import type { StyleGuide } from '../domain/types';

interface Props {
  guide: StyleGuide;
  onApply(pack: StylePack): void;
  onClear(): void;
}

/**
 * 项目级风格包选择器。
 *
 * 选一个包 = 一次性定下整部片子的画面基调（题材、画风、色彩、镜头、时代、约束、负向）。
 * 它是「整片统一调性」那一层：这里定了，项目的每个节点都会自动带上这段风格，
 * 不用逐个节点去写。
 */
export function StylePackPicker({ guide, onApply, onClear }: Props) {
  const packs = stylePacks();
  const groups = presetGroups(packs);
  const active = guide.presetId ?? '';

  return (
    <div className="style-pack-picker">
      <div className="style-pack-head">
        <div>
          <b>项目风格</b>
          <span>整部片子的统一调性。选定后每个节点的提示词都会自动带上这一段。</span>
        </div>
        {active && (
          <button type="button" className="inspector-link" onClick={onClear}>清除</button>
        )}
      </div>
      <div className="style-pack-groups">
        {groups.map((group) => (
          <section key={group} className="style-pack-group">
            <h4>{group}</h4>
            <div className="style-pack-grid">
              {packs.filter((pack) => pack.group === group).map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  className={`style-pack-card ${pack.id === active ? 'active' : ''}`}
                  aria-pressed={pack.id === active}
                  onClick={() => onApply(pack)}
                >
                  <span className="style-pack-title">
                    {pack.id === active && <Check size={12} />}
                    {pack.label}
                  </span>
                  <small>{pack.line}</small>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
