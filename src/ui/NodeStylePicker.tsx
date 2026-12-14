import { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { findStylePack, slotPresetsOf, STYLE_SLOTS, type NegativePreset, type SlotPreset, type StyleSlot } from '../domain/prompts/stylePresets';
import { slotConflicts, yieldedStyleFields } from '../domain/prompts/conflict';
import type { NodeStyleSlots } from '../domain/prompts/compose';
import { PresetPickerDialog } from './PresetPickerDialog';

interface Props {
  slots: NodeStyleSlots;
  /** 项目风格包 id：有值时提示「这一段已经由项目风格提供」。 */
  projectPackId?: string;
  onChange(slot: StyleSlot, presetId: string | undefined): void;
  onNegative(text: string): void;
}

/**
 * 节点级槽位预设（侧栏里的那一段）。
 *
 * 侧栏很窄，而预设目录已经 148 条，所以这里只放两样东西：
 * - 六行摘要：每个槽位当前选了什么，一眼扫完，也好单独清除；
 * - 一个「浏览预设」入口：真正挑预设时弹窗打开。
 *
 * 不在这里平铺整个预设库：那样会常驻占掉六百多像素，
 * 把提示词预览、参考图、运行记录全挤出视口。
 *
 * 槽内互斥、槽间叠加：选了同一槽的另一个预设就是替换，不是追加 ——
 * 自由叠加的提示词是互相矛盾的，出图是糊的。
 */
export function NodeStylePicker({ slots, projectPackId, onChange, onNegative }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const currentLabel = (slot: StyleSlot): string => {
    const id = slots[slot];
    if (!id) return '';
    return slotPresetsOf(slot).find((preset) => preset.id === id)?.label ?? '';
  };

  /** 已经设了值的槽位数：摘要行上给个计数，不用逐行数。 */
  const setCount = STYLE_SLOTS.filter((slot) => slots[slot.key]).length;

  const pack = projectPackId ? findStylePack(projectPackId) : undefined;
  /** 节点跟项目不是一路的槽位（题材、画面风格）。 */
  const conflicts = slotConflicts(projectPackId, slots);
  /** 项目被节点顶掉的那几项。 */
  const yielded = yieldedStyleFields(slots);

  function pick(preset: SlotPreset) {
    onChange(preset.slot, preset.id);
  }

  function pickNegative(preset: NegativePreset) {
    onNegative(preset.text);
  }

  const conflictText = conflicts
    .map((item) => `节点${item.slotLabel}「${item.presetLabel}」与项目风格「${item.packLabel}」不是一路（${item.presetFamily} / ${item.packFamily}）`)
    .join('；');
  const yieldText = yielded.length
    ? `项目「${pack?.label ?? ''}」的${yielded.join('、')}不再注入，只保留项目负向。`
    : '';

  return (
    <div className="node-style-picker">
      {conflicts.length ? (
        <p className="inspector-note">
          {conflictText}。
          {yieldText}
        </p>
      ) : pack && yielded.length ? (
        <p className="inspector-note">
          节点在自己这一层选过了，{yieldText}
        </p>
      ) : pack ? (
        <p className="inspector-note">项目风格「{pack.label}」已自动注入本节点，这里只加这个节点特有的要求。</p>
      ) : null}

      {/* 摘要：六行，一个槽位一行。 */}
      <div className="node-style-slots">
        {STYLE_SLOTS.map((slot) => {
          const label = currentLabel(slot.key);
          const conflict = conflicts.find((item) => item.slot === slot.key);
          return (
            <div key={slot.key} className="node-style-slot-row">
              <span className="node-style-slot-name">{slot.label}</span>
              <span className="node-style-slot-value">
                <b className={label ? '' : 'empty'}>{label || '未设置'}</b>
                {conflict && (
                  <span
                    className="node-style-conflict"
                    title={`与项目风格「${conflict.packLabel}」不一致：项目是${conflict.packFamily}，节点${conflict.slotLabel}是${conflict.presetFamily}`}
                  >
                    与项目风格冲突
                  </span>
                )}
              </span>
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

      <button
        type="button"
        className="node-style-open"
        onClick={() => setPickerOpen(true)}
      >
        <ChevronRight size={13} />
        浏览预设
        <span>{setCount ? `已设 ${setCount}/${STYLE_SLOTS.length}` : '未设置'}</span>
      </button>

      <PresetPickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        slots={slots}
        onPick={pick}
        onPickNegative={pickNegative}
      />
    </div>
  );
}
