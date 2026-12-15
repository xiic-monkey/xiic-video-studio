import { create } from 'zustand';
import type { PromptTemplate } from '../domain/types';
import { deletePromptTemplate, listPromptTemplates, savePromptTemplate } from '../services/tauri';

/**
 * 用户自建的提示词模板。
 *
 * 存在库里（prompt_templates 表），跨项目共用：模板是个人素材，
 * 换一部片子还该在。列表按更新时间倒序，刚存的排最前。
 */
interface TemplateState {
  loaded: boolean;
  loading: boolean;
  templates: PromptTemplate[];
  error?: string;
  load(): Promise<void>;
  /**
   * 存一个模板。
   *
   * 同名就是覆盖：用户拿同一段正文改两笔再存，不该攒出两条一模一样的。
   * 返回 null 表示名字或正文为空，什么都没存。
   */
  save(name: string, body: string): Promise<PromptTemplate | null>;
  remove(id: string): Promise<void>;
}

function sortNewest(templates: PromptTemplate[]): PromptTemplate[] {
  return [...templates].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

/** 正在进行的列表请求：避免并发 load 互相覆盖状态，也保证 save 能等到加载结束。 */
let inFlight: Promise<void> | null = null;

export const useTemplateStore = create<TemplateState>((set, get) => ({
  loaded: false,
  loading: false,
  templates: [],

  load() {
    if (inFlight) return inFlight;
    inFlight = (async () => {
      set({ loading: true, error: undefined });
      try {
        const templates = await listPromptTemplates();
        set({ loaded: true, loading: false, templates: sortNewest(templates) });
      } catch (error) {
        set({ loading: false, error: error instanceof Error ? error.message : String(error) });
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  },

  async save(name, body) {
    const trimmedName = name.trim();
    const trimmedBody = body.trim();
    if (!trimmedName || !trimmedBody) return null;
    // 列表没加载成功时不知道有没有同名模板，先补一次加载；仍失败就不能盲目保存，
    // 否则会按新 id 写出一条同名重复记录。
    if (!get().loaded) {
      await get().load();
      if (!get().loaded) {
        throw new Error(get().error ?? '模板列表加载失败');
      }
    }
    const now = new Date().toISOString();
    const existing = get().templates.find((item) => item.name === trimmedName);
    const template: PromptTemplate = existing
      ? { ...existing, body: trimmedBody, updatedAt: now }
      : { id: `tpl_${crypto.randomUUID()}`, name: trimmedName, body: trimmedBody, createdAt: now, updatedAt: now };
    await savePromptTemplate(template);
    // 以后端为准重新拉取：后端遇到同名会合并到已有记录，id 可能与本地的不同。
    await get().load();
    if (get().loaded) {
      const saved = get().templates.find((item) => item.name === trimmedName);
      if (saved) return saved;
    }
    set({ templates: sortNewest([template, ...get().templates.filter((item) => item.id !== template.id)]) });
    return template;
  },

  async remove(id) {
    await deletePromptTemplate(id);
    set({ templates: get().templates.filter((item) => item.id !== id) });
  },
}));
