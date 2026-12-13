import { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import {
  negativePresets,
  presetGroups,
  slotPresets,
  slotPresetsOf,
  STYLE_SLOTS,
  type SlotPreset,
  type StyleSlot,
} from '../domain/prompts/stylePresets';
import type { NodeStyleSlots } from '../domain/prompts/compose';

interface Props {
  slots: NodeStyleSlots;
  /** 项目风格包名：有值时提示「这一段已经由项目风格提供」。 */
  projectPackLabel?: string;
  onChange(slot: StyleSlot, presetId: string | undefined): void;
  onNegative(text: string): void;
}

/** 搜索用的归一化：忽略大小写、空格与连字符。 */
function normalize(text: string): string {
  return text.toLowerCase().replace(/[\s-]+/g, '');
}

/**
 * 节点级槽位预设。
 *
 * 槽内互斥、槽间叠加：选了同一槽的另一个预设就是替换，不是追加 ——
 * 自由叠加的提示词是互相矛盾的，出图是糊的。
 *
 * 交互上分两层：
 * - 上面六行是「当前选了什么」，一眼能看完，也好清除；
 * - 下面是预设库，一个搜索框统管全部预设。
 *
 * 不用原生 select 的原因：题材 32 条、场景 34 条，加上其它四个槽位一共 150 多条，
 * 分组下拉没法搜、也没法一眼比较。业内（ComfyUI 风格选择器、即梦风格面板）
 * 都是「搜索 + 分组列表」这个结构。
 */
export function NodeStylePicker({ slots, projectPackLabel, onChange, onNegative }: Props) {
  const [query, setQuery] = useState('');
  const [slotFilter, setSlotFilter] = useState<StyleSlot | 'all'>('all');
  const all = useMemo(() => slotPresets(), []);
  const needle = normalize(query.trim());

  /** 命中的预设。按槽位分组，槽内再按分类分组。 */
  const matched = useMemo(() => {
    const inSlot = slotFilter === 'all' ? all : all.filter((preset) => preset.slot === slotFilter);
    if (!needle) return inSlot;
    return inSlot.filter((preset) =>
      normalize(preset.label).includes(needle)
      || normalize(preset.id).includes(needle)
      || normalize(preset.group).includes(needle)
      || normalize(preset.fragment).includes(needle));
  }, [all, needle, slotFilter]);

  /** 每个槽位下命中的分组。 */
  const bySlot = useMemo(() => STYLE_SLOTS.map((slot) => {
    const presets = matched.filter((preset) => preset.slot === slot.key);
    return { slot, presets, groups: presetGroups(presets) };
  }).filter((entry) => entry.presets.length), [matched]);

  const currentLabel = (slot: StyleSlot): string => {
    const id = slots[slot];
    if (!id) return '';
    return slotPresetsOf(slot).find((preset) => preset.id === id)?.label ?? '';
  };

  function pick(preset: SlotPreset) {
    onChange(preset.slot, preset.id);
  }

  return (
    <div className="node-style-picker">
      {projectPackLabel && (
        <p className="inspector-note">项目风格「{projectPackLabel}」已自动注入本节点，这里只加这个节点特有的要求。</p>
      )}

      {/* 当前选择：一行一个槽位，选了什么一眼扫完。 */}
      <div className="node-style-slots">
        {STYLE_SLOTS.map((slot) => {
          const label = currentLabel(slot.key);
          return (
            <div key={slot.key} className="node-style-slot-row">
              <span className="node-style-slot-name">{slot.label}</span>
              <b className={label ? '' : 'empty'}>{label || '未设置'}</b>
              {label && (
                <button
                  type="button"
                  className="node-style-slot-clear"
                  title={`清除${slot.label}`}
                  aria-label={`清除${slot.label}`}
                  onClick={() => onChange(slot.key, undefined)}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* 预设库：一个搜索框管全部槽位。 */}
      <div className="node-style-library">
        <input
          type="search"
          value={query}
          aria-label="搜索预设"
          placeholder="搜索预设：西方奇幻、雨夜、赛博朋克…"
          onChange={(event) => setQuery(event.target.value)}
        />
        {/* 槽位筛选：全部预设摊在一起有 150 多条，得能按维度缩。 */}
        <div className="node-style-filter">
          <button
            type="button"
            className={`node-style-filter-chip ${slotFilter === 'all' ? 'active' : ''}`}
            aria-pressed={slotFilter === 'all'}
            onClick={() => setSlotFilter('all')}
          >
            全部
          </button>
          {STYLE_SLOTS.map((slot) => (
            <button
              key={slot.key}
              type="button"
              className={`node-style-filter-chip ${slotFilter === slot.key ? 'active' : ''}`}
              aria-pressed={slotFilter === slot.key}
              onClick={() => setSlotFilter(slot.key)}
            >
              {slot.label}
            </button>
          ))}
        </div>
        <div className="node-style-library-list">
          {!bySlot.length && (
            <p className="inspector-note">没有匹配的预设。</p>
          )}
          {bySlot.map(({ slot, presets, groups }) => (
            <section key={slot.key} className="node-style-library-group">
              <h4>{slot.label}</h4>
              {groups.map((group) => (
                <div key={group} className="node-style-library-subgroup">
                  <span>{group}</span>
                  <div className="node-style-library-items">
                    {presets.filter((preset) => preset.group === group).map((preset) => {
                      const active = slots[slot.key] === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          className={`node-style-item ${active ? 'active' : ''}`}
                          title={preset.fragment}
                          aria-pressed={active}
                          onClick={() => pick(preset)}
                        >
                          {active && <Check size={11} />}
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>

      <div className="node-style-negative">
        <span>负向预设</span>
        <div className="node-style-negative-list">
          {negativePresets().map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="studio-button secondary"
              title={preset.text}
              onClick={() => onNegative(preset.text)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
