// ============================================================
// SVG 树形可视化渲染器
// ============================================================

import type { ProllyNode } from "./prolly-tree";

// --- 布局常量 ---
const ENTRY_W = 56;
const NODE_H = 44;
const NODE_PAD = 10;
const LEVEL_GAP = 64;
const NODE_GAP = 20;
const MIN_NODE_W = 60;
const HASH_FONT = 10;
const KEY_FONT = 12;

export interface RenderOptions {
  highlightIds?: Set<number>; // 高亮的节点 ID（红色，表示变更）
  dimIds?: Set<number>; // 暗淡的节点 ID（绿色，表示跳过）
  width?: number;
}

interface LayoutNode {
  node: ProllyNode;
  x: number;
  y: number;
  w: number;
  children: LayoutNode[];
}

function nodeWidth(node: ProllyNode): number {
  return Math.max(MIN_NODE_W, node.entries.length * ENTRY_W + NODE_PAD * 2);
}

function subtreeWidth(node: ProllyNode): number {
  if (node.children.length === 0) return nodeWidth(node);
  const childWidths = node.children.map(subtreeWidth);
  return childWidths.reduce((a, b) => a + b, 0) + (node.children.length - 1) * NODE_GAP;
}

function layoutTree(node: ProllyNode, cx: number, y: number): LayoutNode {
  const w = nodeWidth(node);

  if (node.children.length === 0) {
    return { node, x: cx - w / 2, y, w, children: [] };
  }

  const childSubWidths = node.children.map(subtreeWidth);
  const totalChildW = childSubWidths.reduce((a, b) => a + b, 0) + (node.children.length - 1) * NODE_GAP;
  let childX = cx - totalChildW / 2;

  const childLayouts: LayoutNode[] = [];
  for (let i = 0; i < node.children.length; i++) {
    const childCx = childX + childSubWidths[i] / 2;
    childLayouts.push(layoutTree(node.children[i], childCx, y + NODE_H + LEVEL_GAP));
    childX += childSubWidths[i] + NODE_GAP;
  }

  return { node, x: cx - w / 2, y, w, children: childLayouts };
}

function getNodeColor(
  nodeId: number,
  opts: RenderOptions
): { fill: string; stroke: string; textClass: string } {
  if (opts.highlightIds?.has(nodeId)) {
    return { fill: "#451a1a", stroke: "#ef4444", textClass: "node-text-changed" };
  }
  if (opts.dimIds?.has(nodeId)) {
    return { fill: "#0f2922", stroke: "#10b981", textClass: "node-text-skipped" };
  }
  return { fill: "#1e293b", stroke: "#475569", textClass: "node-text-normal" };
}

function renderLayoutNode(ln: LayoutNode, opts: RenderOptions): string {
  const { node } = ln;
  const { fill, stroke, textClass } = getNodeColor(node.id, opts);
  const isLeaf = node.children.length === 0;
  let svg = "";

  // 连接线
  for (const child of ln.children) {
    const fromX = ln.x + ln.w / 2;
    const fromY = ln.y + NODE_H;
    const toX = child.x + child.w / 2;
    const toY = child.y;
    svg += `<line x1="${fromX}" y1="${fromY}" x2="${toX}" y2="${toY}" class="tree-edge"/>`;
  }

  // 节点矩形
  svg += `<rect x="${ln.x}" y="${ln.y}" width="${ln.w}" height="${NODE_H}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;

  // 层级标签
  const levelLabel = isLeaf ? "L0" : `L${node.level}`;
  svg += `<text x="${ln.x + 6}" y="${ln.y + 13}" class="node-level">${levelLabel}</text>`;

  // 哈希值（缩写）
  const shortHash = "#" + node.hash.slice(0, 7);
  svg += `<text x="${ln.x + ln.w - 6}" y="${ln.y + 13}" class="node-hash ${textClass}" text-anchor="end">${shortHash}</text>`;

  // 条目 keys
  const entries = node.entries;
  const startX = ln.x + NODE_PAD;
  for (let i = 0; i < entries.length; i++) {
    const ex = startX + i * ENTRY_W + ENTRY_W / 2;
    const label = isLeaf ? entries[i].key : entries[i].key;
    const truncated = label.length > 7 ? label.slice(0, 6) + "…" : label;
    svg += `<text x="${ex}" y="${ln.y + 32}" class="node-key ${textClass}" text-anchor="middle">${truncated}</text>`;

    // 分隔线
    if (i < entries.length - 1) {
      const sx = startX + (i + 1) * ENTRY_W;
      svg += `<line x1="${sx}" y1="${ln.y + 18}" x2="${sx}" y2="${ln.y + NODE_H - 4}" class="entry-sep"/>`;
    }
  }

  // 子节点
  for (const child of ln.children) {
    svg += renderLayoutNode(child, opts);
  }

  return svg;
}

/**
 * 将 Prolly Tree 渲染为 SVG HTML 字符串
 */
export function renderTree(root: ProllyNode | null, opts: RenderOptions = {}): string {
  if (!root) {
    return `<div class="empty-tree">（空树）</div>`;
  }

  const totalW = subtreeWidth(root);
  const cx = totalW / 2;
  const layout = layoutTree(root, cx, 20);

  // 计算总高度
  function maxY(ln: LayoutNode): number {
    let my = ln.y + NODE_H;
    for (const c of ln.children) my = Math.max(my, maxY(c));
    return my;
  }
  const height = maxY(layout) + 30;
  const width = opts.width ? Math.max(opts.width, totalW + 40) : totalW + 40;
  const offsetX = (width - totalW) / 2;

  return `<svg width="${width}" height="${height}" viewBox="${-offsetX} 0 ${width} ${height}" class="tree-svg">
    ${renderLayoutNode(layout, opts)}
  </svg>`;
}

/**
 * 渲染分块可视化
 * 显示已排序条目、哈希值、边界标记和分块结果
 */
export function renderChunking(
  entries: { entry: { key: string; value: string }; hash: number; isBoundary: boolean }[],
  targetBits: number
): string {
  const mask = (1 << targetBits) - 1;
  let html = '<div class="chunk-viz">';

  // 条目行
  html += '<div class="chunk-entries">';
  let chunkIdx = 0;
  const colors = ["#3b82f6", "#8b5cf6", "#f59e0b", "#10b981", "#ef4444", "#ec4899"];

  for (let i = 0; i < entries.length; i++) {
    const { entry, hash, isBoundary: isBnd } = entries[i];
    const color = colors[chunkIdx % colors.length];
    const lowBits = (hash & mask).toString(2).padStart(targetBits, "0");
    const isLast = i === entries.length - 1;

    html += `<div class="chunk-entry" style="border-bottom: 3px solid ${color}">
      <div class="chunk-entry-key">${entry.key}</div>
      <div class="chunk-entry-val">${entry.value}</div>
      <div class="chunk-entry-hash" title="完整哈希: 0x${hash.toString(16).padStart(8, "0")}">
        ...${lowBits}
      </div>
      ${isBnd ? '<div class="chunk-boundary-marker">✂️ 边界</div>' : ""}
      ${isLast && !isBnd ? '<div class="chunk-boundary-marker last">末尾</div>' : ""}
    </div>`;

    if (isBnd) {
      html += '<div class="chunk-divider"></div>';
      chunkIdx++;
    }
  }

  html += "</div>";

  // 说明
  html += `<div class="chunk-explain">
    <span class="chunk-explain-label">边界条件：</span>
    hash 的最低 ${targetBits} 位全为 1（即 <code>hash & 0b${"1".repeat(targetBits)} == 0b${"1".repeat(targetBits)}</code>）→ 约 1/${1 << targetBits} 概率命中
  </div>`;

  html += "</div>";
  return html;
}
