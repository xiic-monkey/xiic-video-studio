import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { useBoardStore } from '../stores/boardStore';
import { useTemplateStore } from '../stores/templateStore';
import { confirmAction } from '../ui/confirmStore';
import { InspectorSection } from './InspectorSection';
import { defaultTemplateName } from './templates';

interface Props {
  /** 节点当前正文：存模板时用的就是它。 */
  text: string;
  /** 把一段模板追加进节点正文。 */
  onApply(body: string): void;
}

/**
 * Inspector 的「提示词模板」段。
 *
 * 内置槽位预设管的是画面风格那一层；用户自己写的那一整段描述
 * （雨夜的街道、某类镜头的要求）是另一回事，得能存下来、起个名字、
 * 在别的节点上一键插回去。
 *
 * 默认收起：侧栏本来就窄，模板是低频操作，标题上给个数量就够了。
 */
export function TemplateSection({ text, onApply }: Props) {
  const templates = useTemplateStore((state) => state.templates);
  const loaded = useTemplateStore((state) => state.loaded);
  const error = useTemplateStore((state) => state.error);
  const load = useTemplateStore((state) => state.load);
  const save = useTemplateStore((state) => state.save);
  const remove = useTemplateStore((state) => state.remove);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);

  const body = text.trim();

  function openForm() {
    // 默认名取正文第一行前 12 个字：用户多半会直接用它，省得再想。
    setName(defaultTemplateName(body));
    setFormOpen(true);
  }

  async function commit() {
    const trimmed = name.trim();
    if (!trimmed || !body) return;
    setBusy(true);
    try {
      const saved = await save(trimmed, body);
      if (!saved) return;
      useBoardStore.getState().notify(`模板「${saved.name}」已保存`, 'success');
      setFormOpen(false);
      setName('');
    } catch (error) {
      useBoardStore.getState().notify(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function forget(id: string, label: string) {
    const confirmed = await confirmAction({
      title: '删除模板',
      message: `删除模板「${label}」？`,
      detail: '只删这个模板，已经插进节点的正文不受影响。',
      confirmText: '删除',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      await remove(id);
    } catch (error) {
      useBoardStore.getState().notify(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <InspectorSection
      title="提示词模板"
      aside={<span className="studio-badge">{templates.length}</span>}
    >
      {!!templates.length && (
        <div className="template-list">
          {templates.map((template) => (
            <div key={template.id} className="template-row">
              <button
                type="button"
                className="template-item"
                title={`插入「${template.name}」\n${template.body}`}
                onClick={() => onApply(template.body)}
              >
                <span className="template-item-name">{template.name}</span>
              </button>
              <button
                type="button"
                className="template-delete"
                title={`删除模板「${template.name}」`}
                aria-label={`删除模板 ${template.name}`}
                onClick={() => void forget(template.id, template.name)}
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
      {error && (
        <p className="inspector-note">
          模板加载失败：{error}{' '}
          <button
            type="button"
            className="studio-button secondary"
            onClick={() => void load()}
          >
            重试
          </button>
        </p>
      )}
      {!templates.length && !formOpen && !error && (
        <p className="inspector-note">还没有模板。写好一段正文后点「存为模板」，之后任意节点都能一键插入。</p>
      )}

      {formOpen ? (
        <div className="template-save">
          <div className="template-save-row">
            <input
              type="text"
              value={name}
              aria-label="模板名称"
              placeholder="给这段模板起个名字"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void commit();
              }}
            />
            <button
              type="button"
              className="studio-button"
              disabled={busy || !name.trim() || !body}
              onClick={() => void commit()}
            >
              保存
            </button>
            <button
              type="button"
              className="studio-icon-button"
              aria-label="取消存为模板"
              onClick={() => setFormOpen(false)}
            >
              <X size={12} />
            </button>
          </div>
          {!body && <p className="inspector-note">正文是空的，先写点内容再存。</p>}
        </div>
      ) : (
        <button
          type="button"
          className="studio-button secondary template-add"
          title={body ? '把当前正文存成一个模板' : '正文是空的，先写点内容'}
          disabled={!body}
          onClick={openForm}
        >
          <Plus size={12} /> 存为模板
        </button>
      )}
    </InspectorSection>
  );
}
