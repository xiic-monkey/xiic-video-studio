import { useState, type ReactElement } from 'react';
import { applyProductionChange, listProductionEntityPage } from '../../services/tauri';
import { writeChapterScriptToLibrary } from '../../domain/nodes/chapterScript';
import { parseCharacterProfile } from '../../domain/nodes/characterProfile';
import { writeCharacterProfileToLibrary } from '../../domain/nodes/characterLibrary';
import { parseLocationProfile } from '../../domain/nodes/locationProfile';
import { writeLocationProfileToLibrary, writeLocationVariantToLibrary } from '../../domain/nodes/locationLibrary';
import { parseShotBreakdown } from '../../domain/nodes/shotBreakdown';
import { useBoardStore } from '../../stores/boardStore';
import { useStudioStore } from '../../stores/studioStore';
import { Meta, type BodyProps } from './shared';


export function ScriptBody({ node }: BodyProps) {
  const body = String(node.data.body ?? '');
  const lines = body.split(/\n+/).filter((line) => line.trim()).length;
  const beats = String(node.data.beats ?? '').split(/\n+/).filter((line) => line.trim()).length;
  const preview = body.replace(/\s+/g, ' ').trim();
  return (
    <div className="flow-body">
      <p className="flow-title">{String(node.data.title ?? '').trim() || '未命名剧本'}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '正文为空'}</p>
      <Meta items={[`${lines} 段`, beats ? `${beats} 个节拍` : undefined]} />
    </div>
  );
}


/**
 * 章节改编节点卡片。
 *
 * 除了显示标题与正文摘要，还给一个「写入剧本库」按钮：
 * 把改编结果存成生产线里的 script 实体，才接得上现有的拆镜草案与审批。
 */
export function ChapterScriptBody({ node }: BodyProps) {
  const projectId = useStudioStore((state) => state.currentProjectId);
  const apply = useBoardStore((state) => state.apply);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const body = String(node.data.body ?? '');
  const title = String(node.data.title ?? '').trim() || '未命名剧本';
  const lines = body.split(/\n+/).filter((line) => line.trim()).length;
  const preview = body.replace(/\s+/g, ' ').trim();
  const written = Boolean(String(node.data.scriptId ?? '').trim());

  async function writeToLibrary() {
    if (!projectId || writing) return;
    setWriting(true);
    setMessage('');
    try {
      const result = await writeChapterScriptToLibrary({
        listScripts: async (id) => listProductionEntityPage(id, 'script'),
        applyChange: applyProductionChange,
      }, projectId, node);
      if (!result.changed) {
        setMessage('剧本库里的这一集已经是最新内容');
        return;
      }
      // 记住写的是哪一个剧本：再写就更新它，不重复建。
      apply({ type: 'setNodeData', nodeId: node.id, patch: { scriptId: result.scriptId } }, { history: false });
      setMessage(result.created ? '已写入剧本库' : '已更新剧本库里的这一集');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="flow-body">
      <p className="flow-title">{title}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有剧本：连上章节原文并运行一次'}</p>
      <Meta items={[lines ? `${lines} 行` : undefined, written ? '已写入剧本库' : undefined]} />
      <div className="flow-source-actions nodrag">
        <button
          type="button"
          className="studio-button secondary"
          disabled={!projectId || writing || !body.trim()}
          onClick={(event) => { event.stopPropagation(); void writeToLibrary(); }}
        >
          {writing ? '写入中…' : written ? '更新剧本库' : '写入剧本库'}
        </button>
      </div>
      {message && <p className="inspector-note">{message}</p>}
    </div>
  );
}


/**
 * 环境拆解节点卡片。
 *
 * 档案里可能有好几个地点，所以卡片显示地点数量；
 * 「写入主体库」把每个地点建成主体库里的一条地点主体（版本 v1）。
 */
export function LocationProfileBody({ node }: BodyProps) {
  const projectId = useStudioStore((state) => state.currentProjectId);
  const apply = useBoardStore((state) => state.apply);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const profile = String(node.data.profile ?? '').trim();
  const locations = parseLocationProfile(String(node.data.data ?? ''))?.locations ?? [];
  // 没写空间的地点写进主体库只是一个空壳，不写。
  const writable = locations.filter((location) => location.name.trim() && location.description.trim());
  const written = (node.data.written ?? {}) as Record<string, { id: string; descriptor: string }>;
  const writtenCount = Object.keys(written).length;
  const preview = profile.replace(/\s+/g, ' ').trim();

  async function writeToLibrary() {
    if (!projectId || writing) return;
    setWriting(true);
    setMessage('');
    try {
      const result = await writeLocationProfileToLibrary({
        listSubjects: async (id) => listProductionEntityPage(id, 'subject'),
        applyChange: applyProductionChange,
      }, projectId, writable, written);
      apply({
        type: 'setNodeData',
        nodeId: node.id,
        patch: { subjectIds: result.subjectIds, written: result.written },
      }, { history: false });
      if (!result.created && !result.updated) {
        setMessage(result.skipped ? '主体库里的这些地点已经是最新内容' : '没有可写入的地点：先补上地点描述');
        return;
      }
      const parts = [
        result.created ? `新建 ${result.created} 个地点` : '',
        result.updated ? `更新 ${result.updated} 个地点` : '',
      ].filter(Boolean);
      setMessage(`已写入主体库：${parts.join('，')}`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="flow-body">
      <p className="flow-title">{locations[0]?.name ?? '环境拆解'}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有环境档案：连上章节原文并运行一次'}</p>
      <Meta items={[
        locations.length ? `${locations.length} 个地点` : undefined,
        writtenCount ? `已写入 ${writtenCount} 个地点` : undefined,
      ]} />
      <div className="flow-source-actions nodrag">
        <button
          type="button"
          className="studio-button secondary"
          disabled={!projectId || writing || !writable.length}
          onClick={(event) => { event.stopPropagation(); void writeToLibrary(); }}
        >
          {writing ? '写入中…' : writtenCount ? '更新主体库' : '写入主体库'}
        </button>
      </div>
      {message && <p className="inspector-note">{message}</p>}
    </div>
  );
}


/**
 * 环境变体节点卡片。
 *
 * 变体是同一个地点的新状态，写进主体库时是追加一个版本，
 * 所以按钮文案是「更新主体库」。
 */
export function LocationVariantBody({ node }: BodyProps) {
  const projectId = useStudioStore((state) => state.currentProjectId);
  const apply = useBoardStore((state) => state.apply);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const locationName = String(node.data.locationName ?? '').trim() || '未指定地点';
  const variant = String(node.data.variant ?? '').trim();
  const description = String(node.data.description ?? '').trim();
  const subjectId = String(node.data.subjectId ?? '').trim();
  const written = String(node.data.written ?? '').trim();
  const preview = description.replace(/\s+/g, ' ').trim();

  async function writeToLibrary() {
    if (!projectId || writing) return;
    setWriting(true);
    setMessage('');
    try {
      const result = await writeLocationVariantToLibrary({
        listSubjects: async (id) => listProductionEntityPage(id, 'subject'),
        applyChange: applyProductionChange,
      }, projectId, locationName, description, subjectId && written ? { id: subjectId, descriptor: written } : undefined);
      apply({
        type: 'setNodeData',
        nodeId: node.id,
        patch: { subjectId: result.subjectId, written: description },
      }, { history: false });
      setMessage(result.skipped ? '主体库里已经是这一版描述' : result.created ? '已在主体库新建这个地点' : '已给这个地点追加一个版本');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="flow-body">
      <p className="flow-title">{locationName}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有变体描述：连上环境档案并运行一次'}</p>
      <Meta items={[variant || undefined, subjectId ? '已写入主体库' : undefined]} />
      <div className="flow-source-actions nodrag">
        <button
          type="button"
          className="studio-button secondary"
          disabled={!projectId || writing || !description.trim() || !locationName.trim()}
          onClick={(event) => { event.stopPropagation(); void writeToLibrary(); }}
        >
          {writing ? '写入中…' : subjectId ? '更新主体库' : '写入主体库'}
        </button>
      </div>
      {message && <p className="inspector-note">{message}</p>}
    </div>
  );
}


/**
 * 角色拆解节点卡片。
 *
 * 「写入主体库」把这份档案存成生产线里的一条角色主体（版本 v1）。
 * 角色不像地点那样能按名字归并 —— 同名的人可能不是一个人 ——
 * 所以匹配不上就新建一条主体，别把两个人的档案混成一条。
 */
export function CharacterProfileBody({ node }: BodyProps) {
  const projectId = useStudioStore((state) => state.currentProjectId);
  const apply = useBoardStore((state) => state.apply);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const name = String(node.data.characterName ?? '').trim() || '未指定角色';
  const source = String(node.data.sourceLabel ?? '').trim();
  const profile = String(node.data.profile ?? '').trim().replace(/\s+/g, ' ');
  const structured = parseCharacterProfile(String(node.data.data ?? ''));
  const written = (node.data.written ?? {}) as Record<string, { id: string; descriptor: string }>;
  const writtenCount = Object.keys(written).length;

  async function writeToLibrary() {
    if (!projectId || writing) return;
    setWriting(true);
    setMessage('');
    try {
      const result = await writeCharacterProfileToLibrary({
        listSubjects: async (id) => listProductionEntityPage(id, 'subject'),
        applyChange: applyProductionChange,
      }, projectId, {
        name: String(node.data.characterName ?? '').trim(),
        descriptor: String(node.data.profile ?? '').trim(),
        aliases: structured?.aliases ?? [],
      }, written);
      apply({
        type: 'setNodeData',
        nodeId: node.id,
        patch: { subjectId: result.subjectId, written: result.written },
      }, { history: false });
      if (result.skipped) { setMessage('主体库里的这个角色已经是最新内容'); return; }
      setMessage(result.created ? '已在主体库新建这个角色' : '已给这个角色追加一个版本');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="flow-body">
      <p className="flow-title">{name}</p>
      <p className="flow-quote">{profile ? (profile.length > 120 ? `${profile.slice(0, 120)}…` : profile) : '档案为空：连上原文并运行一次'}</p>
      <Meta items={[source || undefined, writtenCount ? '已写入主体库' : undefined]} />
      <div className="flow-source-actions nodrag">
        <button
          type="button"
          className="studio-button secondary"
          disabled={!projectId || writing || !profile}
          onClick={(event) => { event.stopPropagation(); void writeToLibrary(); }}
        >
          {writing ? '写入中…' : writtenCount ? '更新主体库' : '写入主体库'}
        </button>
      </div>
      {message && <p className="inspector-note">{message}</p>}
    </div>
  );
}


/**
 * AI 拆镜节点卡片。
 *
 * 卡片显示镜头数与总时长：这两个数是「能不能直接开拍」的判断依据，
 * 比显示原文摘要有用。
 */
export function ShotBreakdownBody({ node }: BodyProps) {
  const breakdown = parseShotBreakdown(String(node.data.data ?? ''));
  const shots = breakdown?.shots ?? [];
  const total = shots.reduce((sum, shot) => sum + shot.durationSeconds, 0);
  const preview = String(node.data.profile ?? '').replace(/\s+/g, ' ').trim();
  return (
    <div className="flow-body">
      <p className="flow-title">{shots.length ? `${shots.length} 个镜头` : 'AI 拆镜'}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有分镜清单：连上原文并运行一次'}</p>
      <Meta items={[
        shots.length ? `${shots.length} 镜` : undefined,
        total ? `共 ${total} 秒` : undefined,
        String(node.data.sourceLabel ?? '').trim() || undefined,
      ]} />
    </div>
  );
}


/**
 * 镜头提示词组装节点卡片。
 *
 * 显示组装的是第几镜与总字数，让人一眼看出拿到的提示词对不对镜头。
 */
export function ShotPromptBody({ node }: BodyProps) {
  const index = Number(node.data.shotIndex ?? 0);
  const output = String(node.data.output ?? '').trim();
  const preview = output.replace(/\s+/g, ' ').trim();
  const chars = [...output].length;
  return (
    <div className="flow-body">
      <p className="flow-title">{index > 0 ? `第 ${index} 镜提示词` : '整集提示词'}</p>
      <p className="flow-quote">{preview ? (preview.length > 120 ? `${preview.slice(0, 120)}…` : preview) : '还没有组装结果：连上镜头结构与档案并运行一次'}</p>
      <Meta items={[
        chars ? `${chars} 字` : undefined,
        String(node.data.negative ?? '').trim() ? '含负向约束' : undefined,
      ]} />
    </div>
  );
}
