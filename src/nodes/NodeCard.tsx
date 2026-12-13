import { useState } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Play, Square } from 'lucide-react';
import { getNodeDefinition, VIDEO_MODE_LABEL, VIDEO_PORT_MODE, visibleInputPorts } from '../domain/nodes/definitions';
import type { PortDef } from '../domain/nodes/types';
import type { DataType } from '../domain/types';
import { connectedPortsOf, nodeColor, type StudioNodeData } from '../canvas/mapping';
import { candidateKind } from '../domain/nodes/candidate';
import { useBoardStore } from '../stores/boardStore';
import { useRunStore } from '../stores/runStore';
import { useRunController } from '../run/controller';
import { ResultViewer } from '../ui/ResultViewer';
import { BODIES } from './bodies';
import { durationLabel, statusOf, summarizeNode } from './summary';

/**
 * 素材端口的来源提示。
 *
 * 图像族写「出图节点或素材」而不是「图片素材节点」：任何出图节点
 * （图片 / 场景设定图 / 场景角色合成 / 三视图…）的产物都能当参考图，
 * 只写素材节点会让人以为别处接不上。
 */
function sourceHint(port: PortDef): string | undefined {
  if (port.dataType === 'image' || port.dataType === 'frame') return '出图节点或素材';
  if (port.dataType === 'video') return '视频素材';
  if (port.dataType === 'audio') return '音频素材';
  if (port.dataType === 'text') return '文本节点';
  return undefined;
}

/**
 * 端口点的类型配色。
 *
 * 端口点只有指甲盖大，光看形状分不出接的是什么类型，用颜色编码后
 * 一眼就能和连线对上（同色族）。色值复用 tokens.css 里的连线角色色，
 * 换主题只改一处。
 */
const PORT_TYPE_COLOR: Record<DataType, string> = {
  text: 'var(--edge-prompt)',
  script: 'var(--edge-script)',
  beat: 'var(--edge-script)',
  character: 'var(--edge-character-ref)',
  location: 'var(--edge-location-ref)',
  prop: 'var(--edge-prop-ref)',
  image: 'var(--edge-reference-image)',
  frame: 'var(--edge-frame)',
  video: 'var(--edge-video-clip)',
  audio: 'var(--edge-audio)',
  timeline: 'var(--edge-timeline)',
  any: 'var(--edge-timeline)',
};

function portDotColor(dataType: DataType): string {
  return PORT_TYPE_COLOR[dataType] ?? 'var(--edge-timeline)';
}

export function NodeCard({ data, selected }: NodeProps<Node<StudioNodeData>>) {
  const [viewerOpen, setViewerOpen] = useState(false);
  const node = data.domain;
  const def = getNodeDefinition(node.type);
  const run = useRunStore((state) => {
    const runId = state.latestByNode[node.id];
    return runId ? state.runs[runId] : undefined;
  });
  const busy = useRunController((state) => Boolean(state.busy[node.id]));
  const requestRun = useRunController((state) => state.requestRun);
  const cancelActiveRun = useRunController((state) => state.cancelRun);
  const active = run?.status === 'queued' || run?.status === 'running';

  /**
   * 这个节点上已经接上的输入端口。
   *
   * 返回字符串而不是数组：zustand 用 Object.is 比较，
   * 数组每次都是新引用，会让所有节点卡在画布拖动时反复重渲染。
   */
  const connectedPorts = useBoardStore((state) => {
    const board = state.board;
    return board ? connectedPortsOf(board).get(node.id) ?? '' : '';
  });
  const connected = connectedPorts ? connectedPorts.split(',') : [];

  if (!def) {
    return <div className="flow-node flow-node-unknown">{node.type}</div>;
  }

  const Body = BODIES[node.type];
  const badge = statusOf(run);
  const accent = nodeColor(node.type);
  const activeInputs = visibleInputPorts(def, node);
  const hasPorts = def.inputs.length > 0 || def.outputs.length > 0;
  // 还没产出东西时，把「这个节点会产出什么」写在卡片上：
  // 节点名字只说类别，不说跑完会拿到手什么，光看名字猜不出来。
  // 备注、分组这类不产出任何东西的节点不写这句。
  const produced = Boolean(run && run.status === 'succeeded' && run.outputAssetIds.length);
  const showProduct = !produced && def.outputs.length > 0;

  return (
    <div
      className={`flow-node type-${node.type}${selected ? ' is-selected' : ''}${data.stale ? ' is-stale' : ''}${node.type === 'group' ? ' is-group' : ''}`}
      style={{ borderColor: selected ? 'var(--mint)' : data.stale ? 'var(--warning)' : accent }}
      title={`${node.type} · v${node.typeVersion}`}
    >
      <header>
        <span className="flow-node-type" style={{ background: accent }} />
        <b>{def.title}</b>
        {node.ui?.pinned && <span className="flow-node-lock">锁定</span>}
        {data.stale && <span className="flow-node-stale">结果已过期</span>}
        <span className={`flow-status tone-${badge.tone}`} title={run?.error?.message}>{badge.label}</span>
        {!!def.actions.length && (
          <button
            type="button"
            className="nodrag flow-node-run"
            title={active ? '取消运行' : '运行'}
            disabled={busy}
            onClick={(event) => {
              event.stopPropagation();
              void (active ? cancelActiveRun(node.id) : requestRun(node.id));
            }}
          >
            {active ? <Square size={11} /> : <Play size={11} />}
          </button>
        )}
      </header>
      {Body ? <Body node={node} run={run} /> : <p className="flow-quote">{summarizeNode(node)}</p>}
      {showProduct && <p className="flow-product">产物：{def.product}</p>}
      {node.type !== 'group' && (
        <footer>
          {run && run.outputAssetIds.length > 0 ? (
            <button
              type="button"
              className="nodrag flow-node-result-link"
              title="查看运行结果"
              onClick={(event) => {
                event.stopPropagation();
                setViewerOpen(true);
              }}
            >
              {run.outputAssetIds.length} 个结果
            </button>
          ) : <span />}
          <span>{durationLabel(run)}</span>
        </footer>
      )}
      {run && (
        <ResultViewer
          open={viewerOpen}
          run={run}
          kind={candidateKind(node.type)}
          onClose={() => setViewerOpen(false)}
        />
      )}
      {hasPorts && (
        <div className="flow-port-layer">
          <div className="flow-port-col flow-port-col-in">
            {def.inputs.map((port) => {
              const active = activeInputs.some((item) => item.key === port.key);
              // 被当前模式挡住的端口要写清楚它要什么模式：
              // 只标灰的话，用户只会看到「连不上」，不知道差在哪一步。
              // 只有视频节点有被模式挡住的端口，所以这里也要看节点类型。
              const needMode = def.type === 'video' ? VIDEO_PORT_MODE[port.key] : undefined;
              // 空着的素材端口才需要提示来源；算一次，别在条件里和正文里各调一遍。
              const hint = active && !connected.includes(port.key) ? sourceHint(port) : undefined;
              return (
                <div className={`flow-port flow-port-in${active ? '' : ' is-inactive'}`} key={port.key}>
                  <Handle type="target" position={Position.Left} id={port.key} className="flow-handle" />
                  <span className="flow-port-label nodrag">
                    <i className="flow-port-dot" style={{ background: portDotColor(port.dataType) }} />
                    <b>{port.label}{port.required ? ' *' : ''}</b>
                    {/* 素材输入端口空着时告诉用户从哪来，不然就是个悬空的小圆点。
                        参考图不只来自素材节点：任何出图节点（图片 / 设定图 / 成品画面）
                        的产物都能当参考图，所以这里写「出图节点或素材」。 */}
                    {hint && <em className="flow-port-hint">{hint}</em>}
                    {!active && needMode && (
                      <em className="flow-port-hint">需「{VIDEO_MODE_LABEL[needMode]}」</em>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="flow-port-col flow-port-col-out">
            {def.outputs.map((port) => (
              <div className="flow-port flow-port-out" key={port.key}>
                <span className="flow-port-label nodrag">
                  <b>{port.label}</b>
                  <i className="flow-port-dot" style={{ background: portDotColor(port.dataType) }} />
                </span>
                <Handle type="source" position={Position.Right} id={port.key} className="flow-handle" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
