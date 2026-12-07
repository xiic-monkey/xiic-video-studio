import type { FieldDef } from '../domain/nodes/types';
import { useBoardStore } from '../stores/boardStore';

export interface FieldChangeOptions {
  history: boolean;
}

/**
 * 下拉框当前该显示哪个值。
 *
 * 老节点上没有这个字段（字段是后加的）时值是空的，
 * 直接绑空串会让下拉框什么都不选中：看着像坏了，实际后端读的是默认值。
 * 落到第一个选项上，界面上显示的就是真正生效的那个值。
 */
export function selectValue(field: FieldDef, value: unknown): string {
  const raw = String(value ?? '');
  const options = field.options ?? [];
  if (options.some((option) => option.value === raw)) return raw;
  return options[0]?.value ?? raw;
}

interface FieldEditorProps {
  field: FieldDef;
  value: unknown;
  onChange(field: FieldDef, value: unknown, options: FieldChangeOptions): void;
}

export function FieldEditor({ field, value, onChange }: FieldEditorProps) {
  const textual = field.type === 'text' || field.type === 'textarea';

  function onTextChange(next: string) {
    onChange(field, next, { history: false });
  }

  return (
    <div className="inspector-field">
      <span>{field.label}</span>
      {field.type === 'textarea' && (
        <textarea
          className="nodrag"
          rows={4}
          value={String(value ?? '')}
          placeholder={field.placeholder}
          onFocus={() => useBoardStore.getState().beginGesture()}
          onBlur={() => useBoardStore.getState().endGesture()}
          onChange={(event) => onTextChange(event.target.value)}
        />
      )}
      {field.type === 'text' && (
        <input
          className="nodrag"
          value={String(value ?? '')}
          placeholder={field.placeholder}
          onFocus={() => useBoardStore.getState().beginGesture()}
          onBlur={() => useBoardStore.getState().endGesture()}
          onChange={(event) => onTextChange(event.target.value)}
        />
      )}
      {field.type === 'number' && (
        <input
          className="nodrag"
          type="number"
          value={value === undefined || value === null ? '' : String(value)}
          min={field.min}
          max={field.max}
          step={field.step}
          placeholder={field.placeholder}
          onChange={(event) => {
            const raw = event.target.value;
            onChange(field, raw === '' ? '' : Number(raw), { history: true });
          }}
        />
      )}
      {field.type === 'select' && (
        <select
          className="nodrag"
          value={selectValue(field, value)}
          onChange={(event) => onChange(field, event.target.value, { history: true })}
        >
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      )}
      {field.type === 'toggle' && (
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(value)}
          className="inspector-toggle"
          onClick={() => onChange(field, !value, { history: true })}
        >
          <span>{Boolean(value) ? '开启' : '关闭'}</span>
          <i />
        </button>
      )}
      {field.help && <small>{field.help}</small>}
      {textual && <small>编辑时自动合并为一个撤销步骤</small>}
    </div>
  );
}
