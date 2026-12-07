import { useState } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Play, Square } from 'lucide-react';
import { getNodeDefinition, visibleInputPorts } from '../domain/nodes/definitions';
import { connectedPortsOf, nodeColor, type StudioNodeData } from '../canvas/mapping';
import { candidateKind } from '../inspector/model';
import { useBoardStore } from '../stores/boardStore';
import { useRunStore } from '../stores/runStore';
import { useRunController } from '../run/controller';
import { ResultViewer } from '../ui/ResultViewer';
import { BODIES } from './bodies';
import { durationLabel, statusOf, summarizeNode } from './summary';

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
        <div className="flow-ports">
          <div className="flow-ports-in">
            {def.inputs.map((port) => (
              <div
                className={`flow-port flow-port-in${activeInputs.some((item) => item.key === port.key) ? '' : ' is-inactive'}`}
                key={port.key}
              >
                <Handle type="target" position={Position.Left} id={port.key} className="flow-handle" />
                <span>{port.label}{port.required ? ' *' : ''}</span>
                {/* 素材输入端口空着时告诉用户从哪来，不然就是个悬空的小圆点。
                    当前模式不接受的端口不给这个提示——那个端口本来就不该连，
                    提示「从图片素材节点拖入」只会把人引到一条必然报错的连线上。 */}
                {activeInputs.some((item) => item.key === port.key)
                  && (port.dataType === 'image' || port.dataType === 'frame' || port.dataType === 'video' || port.dataType === 'audio' || port.dataType === 'text')
                  && !connected.includes(port.key) && (
                  <span className="flow-port-hint">
                    {port.dataType === 'video' ? '视频素材节点'
                      : port.dataType === 'audio' ? '音频素材节点'
                        : port.dataType === 'text' ? '文本素材节点'
                          : '图片素材节点'}
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="flow-ports-out">
            {def.outputs.map((port) => (
              <div className="flow-port flow-port-out" key={port.key}>
                <span>{port.label}</span>
                <Handle type="source" position={Position.Right} id={port.key} className="flow-handle" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
