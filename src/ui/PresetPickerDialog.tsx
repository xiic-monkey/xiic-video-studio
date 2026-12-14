import { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { Dialog } from './Dialog';
import {
  findSlotPreset,
  negativePresets,
  presetGroups,
  slotPresets,
  STYLE_SLOTS,
  type NegativePreset,
  type SlotPreset,
  type StyleSlot,
} from '../domain/prompts/stylePresets';
import { readRecentPresetIds, notePresetUsed } from './presetHistory';

interface Props {
  open: boolean;
  onClose(): void;
  /** 当前各槽位选中的预设 id。 */
  slots: Partial<Record<StyleSlot, string>>;
  /** 选一个槽位预设。槽位由预设自己决定，不额外传。 */
  onPick(preset: SlotPreset): void;
  /** 选一个负向预设：填进节点的负向提示框。 */
  onPickNegative(preset: NegativePreset): void;
}

/** 搜索用的归一化：忽略大小写、空格与连字符。 */
function normalize(text: string): string {
  return text.toLowerCase().replace(/[\s-]+/g, '');
}

/**
 * 预设选择弹窗。
 *
 * 为什么是弹窗而不是侧边栏里摊着：
 * 目录扩到 148 条之后，侧栏那种「搜索框 + 筛选条 + 滚动列表」的形态
 * 常驻占掉六百多像素，把 Inspector 里其它段（提示词预览、参考图、运行记录）
 * 全挤出视口 —— 侧栏是窄的，不该由一个可选项吃满。
 *
 * 所以侧栏只留一行摘要（每个槽位当前选了什么）加一个触发按钮，
 * 真正挑预设时再弹出来：弹窗想开多大开多大，搜得到也看得全。
 * 业内（ComfyUI 风格选择器、即梦风格面板）都是这个结构。
 */
export function PresetPickerDialog({ open, onClose, slots, onPick, onPickNegative }: Props) {
  const [query, setQuery] = useState('');
  const [slotFilter, setSlotFilter] = useState<StyleSlot | 'all'>('all');
  const all = useMemo(() => slotPresets(), []);
  const needle = normalize(query.trim());

  /** 命中的预设。先按槽位筛，再按关键词筛。 */
  const matched = useMemo(() => {
    const inSlot = slotFilter === 'all' ? all : all.filter((preset) => preset.slot === slotFilter);
    if (!needle) return inSlot;
    return inSlot.filter((preset) =>
      normalize(preset.label).includes(needle)
      || normalize(preset.id).includes(needle)
      || normalize(preset.group).includes(needle)
      || normalize(preset.fragment).includes(needle));
  }, [all, needle, slotFilter]);

  /** 按槽位分组，槽内再按分类分组。 */
  const bySlot = useMemo(() => STYLE_SLOTS.map((slot) => {
    const presets = matched.filter((preset) => preset.slot === slot.key);
    return { slot, presets, groups: presetGroups(presets) };
  }).filter((entry) => entry.presets.length), [matched]);

  /** 命中的负向预设。负向不占槽位，按名字搜就行。 */
  const matchedNegative = useMemo(() => {
    const items = negativePresets();
    if (!needle) return items;
    return items.filter((preset) =>
      normalize(preset.label).includes(needle) || normalize(preset.text).includes(needle));
  }, [needle]);

  /**
   * 最近用过的预设，置在最上面。
   *
   * 只在没搜东西、也没锁定某个槽位时出现：搜了就是在找特定的东西，
   * 置顶一排历史反而挡路。每次打开都重新读一遍（用过了就是最新的）。
   */
  const recent = useMemo(() => {
    if (!open || needle || slotFilter !== 'all') return [];
    return readRecentPresetIds()
      .map((id) => findSlotPreset(id))
      .filter((preset): preset is SlotPreset => Boolean(preset));
  }, [open, needle, slotFilter]);

  function handlePick(preset: SlotPreset) {
    // 记一笔「用过」：下次打开时置顶一排最近用过的，省得重新搜。
    notePresetUsed(preset.id);
    onPick(preset);
    // 选完就关：用户的目标是「给这一槽选一个」，不是留在弹窗里连着挑六个槽。
    close();
  }

  function handlePickNegative(preset: NegativePreset) {
    onPickNegative(preset);
    close();
  }

  /**
   * 关闭并清空搜索与筛选。
   *
   * 这个组件一直挂载着（Dialog 只在 open 时渲染内容），所以不清的话
   * 下次打开会带着上次的搜索词：用户看到「雨夜」筛出 3 条，却不知道是自己搜的，
   * 反而以为目录里就这么几条。关掉就还原成干净的「全部」。
   */
  function close() {
    setQuery('');
    setSlotFilter('all');
    onClose();
  }

  return (
    <Dialog open={open} onClose={close} label="选择风格预设" className="preset-picker">
      <header className="preset-picker-head">
        <h2>选择风格预设</h2>
        <button type="button" className="studio-icon-button" aria-label="关闭" onClick={close}>
          <X size={14} />
        </button>
      </header>

      <div className="preset-picker-search">
        <Search size={13} />
        <input
          type="search"
          value={query}
          aria-label="搜索预设"
          placeholder="搜索预设：西方奇幻、雨夜、赛博朋克…"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {/* 槽位筛选：全部预设摊开有 148 条，得能按维度缩。 */}
      <div className="preset-picker-filter">
        <button
          type="button"
          className={`preset-picker-chip ${slotFilter === 'all' ? 'active' : ''}`}
          aria-pressed={slotFilter === 'all'}
          onClick={() => setSlotFilter('all')}
        >
          全部
        </button>
        {STYLE_SLOTS.map((slot) => (
          <button
            key={slot.key}
            type="button"
            className={`preset-picker-chip ${slotFilter === slot.key ? 'active' : ''}`}
            aria-pressed={slotFilter === slot.key}
            onClick={() => setSlotFilter(slot.key)}
          >
            {slot.label}
          </button>
        ))}
      </div>

      <div className="preset-picker-list">
        {!!recent.length && (
          <section className="preset-picker-group">
            <h4>最近用过</h4>
            <div className="preset-picker-items">
              {recent.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="preset-picker-item"
                  title={preset.fragment}
                  onClick={() => handlePick(preset)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </section>
        )}
        {!bySlot.length && !matchedNegative.length && (
          <p className="inspector-note">没有匹配的预设。</p>
        )}
        {bySlot.map(({ slot, presets, groups }) => (
          <section key={slot.key} className="preset-picker-group">
            <h4>{slot.label}</h4>
            {groups.map((group) => (
              <div key={group} className="preset-picker-subgroup">
                <span>{group}</span>
                <div className="preset-picker-items">
                  {presets.filter((preset) => preset.group === group).map((preset) => {
                    const active = slots[slot.key] === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`preset-picker-item ${active ? 'active' : ''}`}
                        title={preset.fragment}
                        aria-pressed={active}
                        onClick={() => handlePick(preset)}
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
        {/* 负向预设单独一组：不占槽位，点一下就填进节点的负向提示框。 */}
        {!!matchedNegative.length && (
          <section className="preset-picker-group">
            <h4>负向预设</h4>
            <div className="preset-picker-items">
              {matchedNegative.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="preset-picker-item"
                  title={preset.text}
                  onClick={() => handlePickNegative(preset)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </Dialog>
  );
}
