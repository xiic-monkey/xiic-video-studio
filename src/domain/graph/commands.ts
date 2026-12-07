import { newId } from '../ids';
import type { BoardDoc, BoardEdge, BoardNode } from '../types';
import { danglingEdgeIds } from './dangling';

export type GraphCommand =
  | { type: 'addNode'; node: BoardNode }
  | { type: 'addNodes'; nodes: BoardNode[] }
  | { type: 'removeNode'; nodeId: string }
  | { type: 'moveNode'; nodeId: string; position: { x: number; y: number } }
  | { type: 'resizeNode'; nodeId: string; size: { width: number; height: number } }
  | { type: 'setNodeData'; nodeId: string; patch: Record<string, unknown> }
  | { type: 'setNodeUi'; nodeId: string; patch: NonNullable<BoardNode['ui']> }
  | { type: 'connect'; edge: BoardEdge }
  | { type: 'connectMany'; edges: BoardEdge[] }
  | { type: 'disconnect'; edgeId: string }
  | { type: 'pruneDanglingEdges' }
  | { type: 'setViewport'; viewport: BoardDoc['viewport'] }
  | { type: 'group'; groupId: string; childIds: string[]; label: string; sizes?: Record<string, { width: number; height: number }> }
  | { type: 'ungroup'; groupId: string };

function stamp(doc: BoardDoc): BoardDoc {
  return { ...doc, updatedAt: new Date().toISOString() };
}

/**
 * 节点的绝对坐标。
 *
 * React Flow 里带 parentId 的节点，position 是相对父节点的。
 * group / ungroup / removeNode 都要把节点挪到不同的父节点下，
 * 只有按绝对坐标重算，视觉位置才不会在重挂载时跳掉。
 */
export function absolutePosition(doc: BoardDoc, nodeId: string): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let id: string | undefined = nodeId;
  // 磁盘上的旧数据可能带出环的 parentId，防一手死循环。
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const node: BoardNode | undefined = doc.nodes[id];
    if (!node) break;
    x += node.position.x;
    y += node.position.y;
    id = node.parentId;
  }
  return { x, y };
}

export function applyGraphCommand(doc: BoardDoc, command: GraphCommand): BoardDoc {
  switch (command.type) {
    case 'addNode':
      return stamp({ ...doc, nodes: { ...doc.nodes, [command.node.id]: command.node } });
    case 'addNodes': {
      const nodes = { ...doc.nodes };
      for (const node of command.nodes) nodes[node.id] = node;
      return stamp({ ...doc, nodes });
    }
    case 'removeNode': {
      const nodes = { ...doc.nodes };
      const removed = nodes[command.nodeId];
      delete nodes[command.nodeId];
      if (removed) {
        // 被删节点自己可能也在某个组里，它的 position 是局部坐标，
        // 提升上来的子节点要加上它的绝对坐标才不会跳位。
        const removedPos = absolutePosition(doc, command.nodeId);
        for (const child of Object.values(nodes)) {
          if (child.parentId !== command.nodeId) continue;
          nodes[child.id] = {
            ...child,
            parentId: undefined,
            position: { x: child.position.x + removedPos.x, y: child.position.y + removedPos.y },
          };
        }
      }
      return stamp({ ...doc, nodes });
    }
    case 'moveNode': {
      const node = doc.nodes[command.nodeId];
      if (!node) return doc;
      return stamp({ ...doc, nodes: { ...doc.nodes, [command.nodeId]: { ...node, position: command.position } } });
    }
    case 'resizeNode': {
      const node = doc.nodes[command.nodeId];
      if (!node) return doc;
      return stamp({ ...doc, nodes: { ...doc.nodes, [command.nodeId]: { ...node, size: command.size } } });
    }
    case 'setNodeData': {
      const node = doc.nodes[command.nodeId];
      if (!node) return doc;
      return stamp({ ...doc, nodes: { ...doc.nodes, [command.nodeId]: { ...node, data: { ...node.data, ...command.patch } } } });
    }
    case 'setNodeUi': {
      const node = doc.nodes[command.nodeId];
      if (!node) return doc;
      return stamp({ ...doc, nodes: { ...doc.nodes, [command.nodeId]: { ...node, ui: { ...node.ui, ...command.patch } } } });
    }
    case 'connect':
      return stamp({ ...doc, edges: { ...doc.edges, [command.edge.id]: command.edge } });
    case 'connectMany': {
      const edges = { ...doc.edges };
      for (const edge of command.edges) edges[edge.id] = edge;
      return stamp({ ...doc, edges });
    }
    case 'disconnect': {
      const edges = { ...doc.edges };
      delete edges[command.edgeId];
      return stamp({ ...doc, edges });
    }
    case 'pruneDanglingEdges': {
      // 删节点时保留连线是故意的（好让用户重新连回去），
      // 但有一端节点没了的边永远连不回去，只能一次性清掉。
      const dangling = new Set(danglingEdgeIds(doc));
      if (!dangling.size) return doc;
      const edges = { ...doc.edges };
      for (const id of dangling) delete edges[id];
      return stamp({ ...doc, edges });
    }
    case 'setViewport':
      return stamp({ ...doc, viewport: command.viewport });
    case 'group': {
      const children = command.childIds.map((id) => doc.nodes[id]).filter(Boolean);
      if (!children.length) return doc;
      const sizeOf = (child: BoardNode) => command.sizes?.[child.id] ?? { width: 300, height: 220 };
      // 待分组的节点可能原本就在别的组里，position 是局部坐标。
      // 用绝对坐标算包围盒，新组又是顶层的，换算回来才不会把节点拽走。
      const positions = children.map((child) => absolutePosition(doc, child.id));
      const minX = Math.min(...positions.map((position) => position.x)) - 24;
      const minY = Math.min(...positions.map((position) => position.y)) - 64;
      const maxX = Math.max(...positions.map((position, index) => position.x + sizeOf(children[index]).width));
      const maxY = Math.max(...positions.map((position, index) => position.y + sizeOf(children[index]).height));
      const group: BoardNode = {
        id: command.groupId, type: 'group', typeVersion: 1,
        position: { x: minX, y: minY },
        size: { width: maxX - minX + 24, height: maxY - minY + 24 },
        z: Math.min(...children.map((child) => child.z)) - 1,
        data: { label: command.label, collapsed: false },
      };
      const nodes = { ...doc.nodes, [command.groupId]: group };
      children.forEach((child, index) => {
        nodes[child.id] = {
          ...child,
          parentId: command.groupId,
          position: { x: positions[index].x - minX, y: positions[index].y - minY },
        };
      });
      return stamp({ ...doc, nodes });
    }
    case 'ungroup': {
      const group = doc.nodes[command.groupId];
      if (!group) return doc;
      // 组本身可能嵌在别的组里，group.position 是局部坐标。
      // 提升上来的子节点要加上它的绝对坐标。
      const groupPos = absolutePosition(doc, command.groupId);
      const nodes = { ...doc.nodes };
      delete nodes[command.groupId];
      for (const child of Object.values(nodes)) {
        if (child.parentId !== command.groupId) continue;
        nodes[child.id] = {
          ...child,
          parentId: undefined,
          position: { x: child.position.x + groupPos.x, y: child.position.y + groupPos.y },
        };
      }
      return stamp({ ...doc, nodes });
    }
  }
}

export function addNodeCommand(node: BoardNode): GraphCommand {
  return { type: 'addNode', node };
}

export function connectCommand(edge: BoardEdge): GraphCommand {
  return { type: 'connect', edge };
}

export function makeEdge(source: string, sourcePort: string, target: string, targetPort: string, role: BoardEdge['role']): BoardEdge {
  return { id: newId('edge'), source, sourcePort, target, targetPort, role, createdAt: new Date().toISOString() };
}
