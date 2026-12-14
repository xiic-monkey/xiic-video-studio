import { useMemo, useState } from 'react';
import { Check, ChevronRight, Search, X } from 'lucide-react';
import { presetGroups, stylePacks, type StylePack } from '../domain/prompts/stylePresets';
import type { StyleGuide } from '../domain/types';

interface Props {
  guide: StyleGuide;
  onApply(pack: StylePack): void;
  onClear(): void;
}

/** 搜索用的归一化：忽略大小写、空格与连字符。 */
function normalize(text: string): string {
  return text.toLowerCase().replace(/[\s-]+/g, '');
}

/**
 * 项目级风格包选择器。
 *
 * 选一个包 = 一次性定下整部片子的画面基调（题材、画风、色彩、镜头、时代、约束、负向）。
 * 它是「整片统一调性」那一层：这里定了，项目的每个节点都会自动带上这段风格，
 * 不用逐个节点去写。
 *
 * 目录有 30 个包，全平铺要占六百多像素，把下面的画布列表挤出视口。
 * 所以默认只显示当前选中的那一个 + 一个「更换」入口，
 * 真正挑的时候才展开搜索与分组列表。
 */
export function StylePackPicker({ guide, onApply, onClear }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const packs = useMemo(() => stylePacks(), []);
  const active = guide.presetId ?? '';
  const activePack = packs.find((pack) => pack.id === active);
  const needle = normalize(query.trim());

  /** 命中的包：按名字、分类与说明一起搜。 */
  const matched = useMemo(() => {
    if (!needle) return packs;
    return packs.filter((pack) =>
      normalize(pack.label).includes(needle)
      || normalize(pack.group).includes(needle)
      || normalize(pack.line).includes(needle));
  }, [packs, needle]);

  const groups = presetGroups(matched);

  function apply(pack: StylePack) {
    onApply(pack);
    setOpen(false);
    setQuery('');
  }

  if (!open) {
    return (
      <div className="style-pack-picker is-collapsed">
        <div className="style-pack-head">
          <div>
            <b>项目风格</b>
            <span>整部片子的统一调性。选定后每个节点的提示词都会自动带上这一段。</span>
          </div>
          {activePack && (
            <button type="button" className="inspector-link" onClick={onClear}>清除</button>
          )}
        </div>
        <div className="style-pack-current">
          {activePack ? (
            <>
              <span className="style-pack-current-label">
                <Check size={12} />
                {activePack.label}
              </span>
              <small>{activePack.line}</small>
              <button type="button" className="style-pack-change" onClick={() => setOpen(true)}>
                更换
                <ChevronRight size={12} />
              </button>
            </>
          ) : (
            <>
              <span className="style-pack-current-label empty">未设置项目风格</span>
              <small>选一个包，全项目的节点都会带上这段风格。</small>
              <button type="button" className="style-pack-change" onClick={() => setOpen(true)}>
                选择
                <ChevronRight size={12} />
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="style-pack-picker">
      <div className="style-pack-head">
        <div>
          <b>项目风格</b>
          <span>整部片子的统一调性。选定后每个节点的提示词都会自动带上这一段。</span>
        </div>
        <button type="button" className="inspector-link" onClick={() => { setOpen(false); setQuery(''); }}>
          收起
        </button>
      </div>

      <div className="style-pack-search">
        <Search size={13} />
        <input
          type="search"
          value={query}
          aria-label="搜索风格包"
          placeholder="搜索风格包：西方奇幻、赛博朋克、国风…"
          onChange={(event) => setQuery(event.target.value)}
        />
        {query && (
          <button type="button" aria-label="清空搜索" onClick={() => setQuery('')}>
            <X size={12} />
          </button>
        )}
      </div>

      <div className="style-pack-groups">
        {!matched.length && <p className="inspector-note">没有匹配的风格包。</p>}
        {groups.map((group) => (
          <section key={group} className="style-pack-group">
            <h4>{group}</h4>
            <div className="style-pack-grid">
              {matched.filter((pack) => pack.group === group).map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  className={`style-pack-card ${pack.id === active ? 'active' : ''}`}
                  aria-pressed={pack.id === active}
                  onClick={() => apply(pack)}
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
