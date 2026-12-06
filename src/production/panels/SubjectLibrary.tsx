import { useEffect, useState } from 'react';
import { Trash2, UserRound } from 'lucide-react';
import { applyProductionChange, assetThumbUrl, listSubjectVersions, type ProductionEntity, type SubjectVersionRef } from '../../services/tauri';
import { subjectKindLabel } from '../../domain/production/labels';
import { payloadText } from './payloadText';
import { ReferencePicker } from './ReferencePicker';

/**
 * 主体库。
 *
 * 主体是不可变版本的序列：每次改动都追加一个新版本，不改旧的。
 * 卡片上除了名字与类型，还列出全部版本 ——
 * 「这一版挂了什么参考图」是用户真正要看的，
 * 只显示当前版本号等于什么都没说。
 */
export function SubjectLibrary({ projectId, subjects, busy, onAdd, onRefresh, onDelete }: { projectId?: string; subjects: ProductionEntity[]; busy: boolean; onAdd: (name: string, kind: string, descriptor: string, references: string[]) => void; onRefresh: () => void; onDelete: (entity: ProductionEntity) => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState('character');
  const [descriptor, setDescriptor] = useState('');
  const [references, setReferences] = useState<string[]>([]);
  return <section className="production-panel"><header><div><h2>主体库</h2><p>角色、地点和道具使用不可变版本，镜头绑定具体版本。</p></div></header><form className="subject-create-form" onSubmit={(event) => { event.preventDefault(); if (!name.trim() || !descriptor.trim()) return; onAdd(name.trim(), kind, descriptor.trim(), references); setName(''); setDescriptor(''); setReferences([]); }}><input aria-label="主体名称" placeholder="名称" value={name} onChange={(event) => setName(event.target.value)} /><select aria-label="主体类型" value={kind} onChange={(event) => setKind(event.target.value)}><option value="character">角色</option><option value="location">地点</option><option value="prop">道具</option></select><input aria-label="身份描述" placeholder="身份描述" value={descriptor} onChange={(event) => setDescriptor(event.target.value)} /><button className="studio-button" type="submit" disabled={busy || !name.trim() || !descriptor.trim()}><UserRound size={14} /> 新建主体</button><ReferencePicker projectId={projectId} assetIds={references} onChange={setReferences} /></form><div className="production-card-grid">{subjects.map((subject) => <SubjectCard key={subject.id} projectId={projectId} subject={subject} onRefresh={onRefresh} onDelete={onDelete} />)}{!subjects.length && <div className="production-empty">还没有主体档案。</div>}</div></section>;
}

/**
 * 一张主体卡片。
 *
 * 展开后列出全部版本（描述 + 已挂参考图），
 * 并提供「添加版本」表单：可以给新版本挂参考图。
 */
function SubjectCard({ projectId, subject, onRefresh, onDelete }: { projectId?: string; subject: ProductionEntity; onRefresh: () => void; onDelete: (entity: ProductionEntity) => void }) {
  const [versions, setVersions] = useState<SubjectVersionRef[]>([]);
  const subjectId = subject.id;

  useEffect(() => {
    if (!projectId) { setVersions([]); return; }
    let alive = true;
    void listSubjectVersions(projectId, subjectId)
      .then((items) => { if (alive) setVersions(items); })
      .catch(() => { if (alive) setVersions([]); });
    return () => { alive = false; };
  }, [projectId, subjectId, subject.revision]);

  return <article className="production-card"><header><b>{payloadText(subject, 'name') || subject.id}</b><span>{subjectKindLabel(payloadText(subject, 'kind') || 'character')}</span><button type="button" className="production-item-remove" title="删除主体" aria-label={`删除主体 ${payloadText(subject, 'name') || subject.id}`} onClick={() => { void onDelete(subject); }}><Trash2 size={12} /></button></header><p>{Array.isArray(subject.payload.aliases) ? `${subject.payload.aliases.length} 个别名` : '未设置别名'}</p><small>当前版本 v{String(subject.payload.currentVersion ?? 1)} · 修订 {subject.revision}</small><details className="subject-version-editor"><summary>版本与参考图</summary><SubjectVersionList projectId={projectId} versions={versions} /><SubjectVersionForm projectId={projectId} subject={subject} onRefresh={onRefresh} /></details></article>;
}

/** 全部版本的描述与已挂参考图。 */
function SubjectVersionList({ projectId, versions }: { projectId?: string; versions: SubjectVersionRef[] }) {
  if (!versions.length) return <p className="inspector-note">还没有版本记录。</p>;
  return <ul className="subject-version-list">{versions.map((version) => <li key={version.ordinal}><b>v{version.ordinal}</b><span className="subject-version-descriptor">{version.descriptor || '（无描述）'}</span><ReferenceThumbs projectId={projectId} assetIds={(version.references ?? []).map((item) => item.assetId)} /></li>)}</ul>;
}

/** 一行参考图缩略图。 */
function ReferenceThumbs({ projectId, assetIds }: { projectId?: string; assetIds: string[] }) {
  if (!assetIds.length) return null;
  return <span className="subject-reference-thumbs">{assetIds.map((assetId) => <ReferenceThumb key={assetId} projectId={projectId} assetId={assetId} />)}</span>;
}

function ReferenceThumb({ projectId, assetId }: { projectId?: string; assetId: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    void assetThumbUrl(projectId, assetId)
      .then((value) => { if (alive) setUrl(value); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [projectId, assetId]);
  if (!url) return <i className="subject-reference-thumb" aria-label={`参考图 ${assetId}`} />;
  return <img className="subject-reference-thumb" src={url} alt={`参考图 ${assetId}`} />;
}

/**
 * 添加版本。
 *
 * 新版本可以挂参考图：这些图是「这一版长什么样」的凭据，
 * 比如角色三视图或某件道具的照片。版本不可变，所以图挂在版本上，不挂在主体上。
 */
export function SubjectVersionForm({ projectId, subject, onRefresh }: { projectId?: string; subject: ProductionEntity; onRefresh: () => void }) {
  const [descriptor, setDescriptor] = useState('');
  const [references, setReferences] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    if (!projectId || !descriptor.trim()) return;
    const ordinal = Number(subject.payload.currentVersion ?? 1) + 1;
    setSaving(true);
    setError('');
    try { await applyProductionChange(projectId, crypto.randomUUID(), { [subject.id]: subject.revision }, [{ id: subject.id, kind: 'subject', op: 'createSubjectVersion', payload: { ...subject.payload, version: { ordinal, descriptor: descriptor.trim(), references: references.map((assetId) => ({ assetId })) } } }]); setDescriptor(''); setReferences([]); onRefresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setSaving(false); }
  }
  return <div className="subject-version-form"><textarea aria-label="新版本身份描述" value={descriptor} onChange={(event) => setDescriptor(event.target.value)} placeholder="新版本身份描述" /><ReferencePicker projectId={projectId} assetIds={references} onChange={setReferences} /><button type="button" onClick={() => void save()} disabled={saving || !descriptor.trim()}>保存 v{Number(subject.payload.currentVersion ?? 1) + 1}</button>{error && <p className="production-error" role="alert">{error}</p>}</div>;
}
