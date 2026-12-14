// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deletePromptTemplate, listPromptTemplates, savePromptTemplate } from '../services/tauri';
import { useTemplateStore } from './templateStore';

vi.mock('../services/tauri', () => ({
  listPromptTemplates: vi.fn(),
  savePromptTemplate: vi.fn(),
  deletePromptTemplate: vi.fn(),
}));

describe('templateStore', () => {
  beforeEach(() => {
    useTemplateStore.setState({ loaded: false, loading: false, templates: [] });
    vi.mocked(listPromptTemplates).mockReset().mockResolvedValue([]);
    vi.mocked(savePromptTemplate).mockReset().mockResolvedValue();
    vi.mocked(deletePromptTemplate).mockReset().mockResolvedValue();
  });

  it('load 按更新时间倒序排列', async () => {
    vi.mocked(listPromptTemplates).mockResolvedValue([
      { id: 'a', name: '旧', body: '旧正文', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
      { id: 'b', name: '新', body: '新正文', createdAt: '2026-01-01', updatedAt: '2026-02-01' },
    ]);
    await useTemplateStore.getState().load();
    expect(useTemplateStore.getState().templates.map((item) => item.name)).toEqual(['新', '旧']);
    expect(useTemplateStore.getState().loaded).toBe(true);
  });

  it('保存新模板并落库', async () => {
    const saved = await useTemplateStore.getState().save('雨夜', '雨夜街道');
    expect(saved?.name).toBe('雨夜');
    expect(useTemplateStore.getState().templates).toHaveLength(1);
    expect(savePromptTemplate).toHaveBeenCalledWith(expect.objectContaining({ name: '雨夜', body: '雨夜街道' }));
  });

  it('同名再存是覆盖，不攒出两条', async () => {
    await useTemplateStore.getState().save('雨夜', '雨夜街道');
    const first = useTemplateStore.getState().templates[0];
    const updated = await useTemplateStore.getState().save('雨夜', '雨夜街道，霓虹反光');
    expect(useTemplateStore.getState().templates).toHaveLength(1);
    expect(updated?.id).toBe(first.id);
    expect(updated?.body).toBe('雨夜街道，霓虹反光');
  });

  it('名字或正文为空时不保存', async () => {
    expect(await useTemplateStore.getState().save('  ', '正文')).toBeNull();
    expect(await useTemplateStore.getState().save('名字', '  ')).toBeNull();
    expect(useTemplateStore.getState().templates).toHaveLength(0);
    expect(savePromptTemplate).not.toHaveBeenCalled();
  });

  it('删除模板会落库并从列表移除', async () => {
    await useTemplateStore.getState().save('雨夜', '雨夜街道');
    const id = useTemplateStore.getState().templates[0].id;
    await useTemplateStore.getState().remove(id);
    expect(useTemplateStore.getState().templates).toHaveLength(0);
    expect(deletePromptTemplate).toHaveBeenCalledWith(id);
  });
});
