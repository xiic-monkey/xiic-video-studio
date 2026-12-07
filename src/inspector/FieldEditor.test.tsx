import { describe, expect, it } from 'vitest';
import type { FieldDef } from '../domain/nodes/types';
import { selectValue } from './FieldEditor';

const layoutField: FieldDef = {
  key: 'layout',
  label: '版式',
  type: 'select',
  options: [
    { label: '跟随三视图', value: 'follow' },
    { label: '横版', value: 'landscape' },
    { label: '竖版', value: 'portrait' },
  ],
};

describe('下拉框取值', () => {
  it('值在选项里就原样显示', () => {
    expect(selectValue(layoutField, 'portrait')).toBe('portrait');
  });

  it('老节点没有这个字段时落到第一个选项，而不是显示空白', () => {
    // 字段是后加的：老画布上的节点没有这个值。绑空串会让下拉框什么都不选中，
    // 看着像坏了，而后端其实读的是默认值。
    expect(selectValue(layoutField, undefined)).toBe('follow');
    expect(selectValue(layoutField, '')).toBe('follow');
  });

  it('值不在选项里时也落到第一个选项', () => {
    expect(selectValue(layoutField, 'stale-value')).toBe('follow');
  });
});
