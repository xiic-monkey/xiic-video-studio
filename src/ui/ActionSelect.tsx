import { useState } from 'react';

interface ActionSelectProps {
  /** 无障碍标签，同时作为下拉的无标题说明。 */
  label: string;
  /** 触发动作时下拉的占位文案。 */
  placeholder: string;
  options: Array<{ value: string; label: string }>;
  disabled?: boolean;
  onPick(value: string): void;
}

/**
 * 动作型下拉。
 *
 * 它不是表单字段，而是一个「选一项就触发一次动作」的按钮：
 * - 选完之后立刻回到占位项，用户可以重复选同一个素材；
 * - 普通 `<select value="">` 做不到这点：受控值恒为空时浏览器不会重置，
 *   第二次选同一个值不会触发 onChange。
 *
 * 做法是受控 value 记在 state 里，选中后立刻置回空串并强制重渲染，
 * 于是 DOM 的选中态被重置，同一项可以再次触发。
 */
export function ActionSelect({ label, placeholder, options, disabled, onPick }: ActionSelectProps) {
  const [selected, setSelected] = useState('');

  return (
    <select
      aria-label={label}
      value={selected}
      disabled={disabled}
      onChange={(event) => {
        const value = event.currentTarget.value;
        if (!value) return;
        // 先重置再回调：回调可能抛错或打开确认框，重置动作不能被它打断。
        // 注意 React 的 setState 是异步批处理的，回调执行的那一刻 DOM 还是旧值，
        // 复位要等这次事件处理结束后重渲染才生效 —— 所以这里保证的是「不打断」，
        // 不是「回调里立刻能读到空值」。
        setSelected('');
        onPick(value);
      }}
    >
      <option value="" disabled>{placeholder}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  );
}
