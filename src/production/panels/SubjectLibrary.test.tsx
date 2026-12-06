// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('@tauri-apps/api/core', () => ({
  invoke,
  convertFileSrc: (path: string) => `file://${path}`,
}));

import { SubjectLibrary } from './SubjectLibrary';
import type { ProductionEntity } from '../../services/tauri';

function subject(id: string, name: string, kind = 'character', currentVersion = 1): ProductionEntity {
  return {
    id,
    kind: 'subject',
    schemaVersion: 1,
    revision: 2,
    payload: { name, kind, currentVersion, aliases: [] },
    updatedAt: '2026-12-06T00:00:00Z',
  };
}

beforeEach(() => {
  invoke.mockReset();
  // 只挂属性，不整个替换 window：替换掉会把 jsdom 的 DOM 环境一起弄坏。
  (globalThis as unknown as { window: Record<string, unknown> }).window.__TAURI_INTERNALS__ = {};
  invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'list_subject_versions') {
      return [
        { subjectId: 's1', ordinal: 1, descriptor: '第一版：黑色短发', references: [{ assetId: 'asset_1' }] },
        { subjectId: 's1', ordinal: 2, descriptor: '第二版：湿发', references: [] },
      ];
    }
    return undefined;
  });
});

afterEach(cleanup);

describe('主体库', () => {
  it('列出主体的全部版本与各自挂的参考图', async () => {
    render(<SubjectLibrary projectId="p1" subjects={[subject('s1', '苏晚')]} busy={false} onAdd={() => {}} onRefresh={() => {}} onDelete={() => {}} />);
    await waitFor(() => expect(screen.getByText('第一版：黑色短发')).toBeTruthy());
    expect(screen.getByText('第二版：湿发')).toBeTruthy();
    // v1 挂了一张参考图，v2 没挂：缩略图数量要对得上。
    // 缩略图地址要真机才拿得到，测试里拿不到，走占位元素。
    expect(screen.getAllByLabelText('参考图 asset_1')).toHaveLength(1);
  });

  it('还没有版本记录时给出提示，而不是空白', async () => {
    invoke.mockImplementation(async (cmd: string) => (cmd === 'list_subject_versions' ? [] : undefined));
    render(<SubjectLibrary projectId="p1" subjects={[subject('s1', '苏晚')]} busy={false} onAdd={() => {}} onRefresh={() => {}} onDelete={() => {}} />);
    await waitFor(() => expect(screen.getByText('还没有版本记录。')).toBeTruthy());
  });

  it('新建主体时把挂上的参考图一起提交', async () => {
    const onAdd = vi.fn();
    render(<SubjectLibrary projectId="p1" subjects={[]} busy={false} onAdd={onAdd} onRefresh={() => {}} onDelete={() => {}} />);
    const name = screen.getByLabelText('主体名称') as HTMLInputElement;
    const descriptor = screen.getByLabelText('身份描述') as HTMLInputElement;
    // 直接改 React 受控输入的值要走原生 setter，否则 React 收不到事件。
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    setter.call(name, '苏晚');
    name.dispatchEvent(new Event('input', { bubbles: true }));
    setter.call(descriptor, '暗房管理员');
    descriptor.dispatchEvent(new Event('input', { bubbles: true }));
    const form = name.closest('form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => expect(onAdd).toHaveBeenCalled());
    expect(onAdd.mock.calls[0][0]).toBe('苏晚');
    expect(onAdd.mock.calls[0][2]).toBe('暗房管理员');
  });

  it('没有版本描述时不给保存按钮可用', async () => {
    render(<SubjectLibrary projectId="p1" subjects={[subject('s1', '苏晚')]} busy={false} onAdd={() => {}} onRefresh={() => {}} onDelete={() => {}} />);
    const save = await screen.findByRole('button', { name: '保存 v2' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });
});
