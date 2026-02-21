// ============================================================
// Prolly Tree — 概率 B 树 (Probabilistic B-Tree)
// 学习用实现：结合 B-Tree 的高效查询 + Merkle Tree 的内容寻址
// ============================================================

// --- 哈希函数 ---

/**
 * FNV-1a 32-bit 哈希
 * 快速、分布均匀，用于边界检测（代替滚动哈希的简化版本）
 */
export function fnv1a(data: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    hash ^= data.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * 内容哈希：用两轮 FNV-1a 生成 16 字符的十六进制字符串
 * 模拟 SHA-256 的效果（学习用，非密码学安全）
 */
export function contentHash(data: string): string {
  const h1 = fnv1a(data);
  const h2 = fnv1a(data + "\x00" + String(h1));
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

/**
 * 概率性边界检测
 * 当哈希值的最低 `bits` 位全为 1 时，标记为块边界
 * bits=2 → 1/4 概率 → 平均块大小约 4
 */
export function isBoundary(hashValue: number, bits: number): boolean {
  const mask = (1 << bits) - 1;
  return (hashValue & mask) === mask;
}

// --- 类型定义 ---

export interface Entry {
  key: string;
  value: string;
}

export interface ProllyNode {
  id: number;
  level: number; // 0 = 叶子节点
  entries: Entry[];
  children: ProllyNode[]; // 叶子节点为空数组
  hash: string; // Merkle 哈希
}

// --- 节点 ID 生成 ---
let _nextNodeId = 0;
export function resetNodeIds(): void {
  _nextNodeId = 0;
}

// --- 分块算法 ---

/**
 * 将已排序的条目列表按概率性边界拆分为块
 * 这是 Prolly Tree 的核心机制：
 * - 边界仅取决于条目内容，不取决于插入顺序
 * - 因此相同数据总是产生相同的分块结果（历史无关性）
 */
export function chunkEntries(entries: Entry[], targetBits: number): Entry[][] {
  if (entries.length === 0) return [];

  const chunks: Entry[][] = [];
  let current: Entry[] = [];

  for (let i = 0; i < entries.length; i++) {
    current.push(entries[i]);

    // 最后一个条目自动结束当前块
    if (i === entries.length - 1) {
      chunks.push(current);
      break;
    }

    // 用条目的 key+value 计算哈希，检查是否命中边界
    const h = fnv1a(entries[i].key + ":" + entries[i].value);
    if (isBoundary(h, targetBits)) {
      chunks.push(current);
      current = [];
    }
  }

  return chunks;
}

/**
 * 获取每个条目的边界信息（用于可视化）
 */
export function getBoundaryInfo(
  entries: Entry[],
  targetBits: number
): { entry: Entry; hash: number; isBoundary: boolean }[] {
  return entries.map((entry, i) => {
    const h = fnv1a(entry.key + ":" + entry.value);
    return {
      entry,
      hash: h,
      isBoundary: i < entries.length - 1 && isBoundary(h, targetBits),
    };
  });
}

// --- Merkle 哈希计算 ---

function computeNodeHash(entries: Entry[], children: ProllyNode[]): string {
  if (children.length > 0) {
    // 内部节点：由子节点哈希组合
    return contentHash("I:" + children.map((c) => c.hash).join("|"));
  }
  // 叶子节点：由条目内容组合
  return contentHash("L:" + entries.map((e) => e.key + "=" + e.value).join("|"));
}

// --- Prolly Tree 主类 ---

export class ProllyTree {
  root: ProllyNode | null = null;
  targetBits: number;
  private _entries: Map<string, string> = new Map();

  constructor(targetBits: number = 2) {
    this.targetBits = targetBits;
  }

  /** 从键值对列表构建 Prolly Tree */
  static fromEntries(pairs: [string, string][], targetBits: number = 2): ProllyTree {
    const tree = new ProllyTree(targetBits);
    for (const [k, v] of pairs) {
      tree._entries.set(k, v);
    }
    tree._rebuild();
    return tree;
  }

  /** 克隆一棵树 */
  clone(): ProllyTree {
    return ProllyTree.fromEntries(this.allEntries(), this.targetBits);
  }

  /** 插入或更新键值对 */
  put(key: string, value: string): void {
    this._entries.set(key, value);
    this._rebuild();
  }

  /** 获取值 */
  get(key: string): string | undefined {
    return this._entries.get(key);
  }

  /** 删除键 */
  delete(key: string): boolean {
    const existed = this._entries.delete(key);
    if (existed) this._rebuild();
    return existed;
  }

  /** 获取所有条目（已排序） */
  allEntries(): [string, string][] {
    return [...this._entries.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }

  get size(): number {
    return this._entries.size;
  }

  /**
   * 重建整棵树
   *
   * 注意：生产环境使用增量更新以提高效率。
   * 完全重建的方式更简洁，且完美展示了历史无关性——
   * 因为无论调用多少次 put/delete，最终结果只取决于当前数据集。
   */
  private _rebuild(): void {
    _nextNodeId = 0;

    const sorted: Entry[] = [...this._entries.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, value]) => ({ key, value }));

    if (sorted.length === 0) {
      this.root = null;
      return;
    }

    this.root = this._buildLevels(sorted);
  }

  private _buildLevels(leafEntries: Entry[]): ProllyNode {
    // 第一层：将叶子条目分块
    let chunks = chunkEntries(leafEntries, this.targetBits);
    let level = 0;

    let nodes: ProllyNode[] = chunks.map((chunk) => ({
      id: _nextNodeId++,
      level,
      entries: chunk,
      children: [],
      hash: computeNodeHash(chunk, []),
    }));

    // 逐层向上构建，直到只剩一个节点（根）
    while (nodes.length > 1) {
      level++;

      // 每个子节点产生一个内部条目：(最大key, 子节点哈希)
      const internalEntries: Entry[] = nodes.map((n) => ({
        key: n.entries[n.entries.length - 1].key,
        value: n.hash,
      }));

      // 对内部条目再次分块
      chunks = chunkEntries(internalEntries, this.targetBits);

      let nodeIdx = 0;
      const newNodes: ProllyNode[] = chunks.map((chunk) => {
        const childNodes = nodes.slice(nodeIdx, nodeIdx + chunk.length);
        nodeIdx += chunk.length;
        return {
          id: _nextNodeId++,
          level,
          entries: chunk,
          children: childNodes,
          hash: computeNodeHash(chunk, childNodes),
        };
      });

      nodes = newNodes;
    }

    return nodes[0];
  }
}

// --- Diff 算法 ---

export interface DiffChange {
  type: "added" | "removed" | "modified";
  key: string;
  oldValue?: string;
  newValue?: string;
}

export interface DiffResult {
  changes: DiffChange[];
  nodesCompared: number;
  nodesSkipped: number;
  comparedIds: Set<number>; // 需要逐一检查的节点
  skippedIds: Set<number>; // 哈希匹配直接跳过的节点
}

/**
 * 计算两棵 Prolly Tree 的差异
 * 核心优化：利用 Merkle 哈希跳过未变更的子树
 */
export function diff(treeA: ProllyTree, treeB: ProllyTree): DiffResult {
  const result: DiffResult = {
    changes: [],
    nodesCompared: 0,
    nodesSkipped: 0,
    comparedIds: new Set(),
    skippedIds: new Set(),
  };

  // 计算实际变更（通过合并比较已排序条目）
  result.changes = computeChanges(treeA.allEntries(), treeB.allEntries());

  // 标记节点的检查路径（用于可视化）
  if (treeA.root && treeB.root) {
    walkDiff(treeA.root, treeB.root, result);
  }

  return result;
}

function computeChanges(
  entriesA: [string, string][],
  entriesB: [string, string][]
): DiffChange[] {
  const changes: DiffChange[] = [];
  let iA = 0,
    iB = 0;

  while (iA < entriesA.length && iB < entriesB.length) {
    const [kA, vA] = entriesA[iA];
    const [kB, vB] = entriesB[iB];

    if (kA === kB) {
      if (vA !== vB) changes.push({ type: "modified", key: kA, oldValue: vA, newValue: vB });
      iA++;
      iB++;
    } else if (kA < kB) {
      changes.push({ type: "removed", key: kA, oldValue: vA });
      iA++;
    } else {
      changes.push({ type: "added", key: kB, newValue: vB });
      iB++;
    }
  }

  while (iA < entriesA.length) {
    changes.push({ type: "removed", key: entriesA[iA][0], oldValue: entriesA[iA][1] });
    iA++;
  }
  while (iB < entriesB.length) {
    changes.push({ type: "added", key: entriesB[iB][0], newValue: entriesB[iB][1] });
    iB++;
  }

  return changes;
}

function markAll(node: ProllyNode, ids: Set<number>): void {
  ids.add(node.id);
  for (const child of node.children) markAll(child, ids);
}

function walkDiff(nodeA: ProllyNode, nodeB: ProllyNode, result: DiffResult): void {
  // 哈希匹配 → 整棵子树完全相同，直接跳过！
  if (nodeA.hash === nodeB.hash) {
    markAll(nodeA, result.skippedIds);
    markAll(nodeB, result.skippedIds);
    countNodes(nodeA, (n) => result.nodesSkipped++);
    countNodes(nodeB, (n) => result.nodesSkipped++);
    return;
  }

  // 哈希不匹配 → 需要检查
  result.comparedIds.add(nodeA.id);
  result.comparedIds.add(nodeB.id);
  result.nodesCompared += 2;

  // 尝试匹配子节点
  if (nodeA.children.length > 0 && nodeB.children.length > 0) {
    const usedB = new Set<number>();

    for (const cA of nodeA.children) {
      // 先尝试哈希精确匹配（完全相同的子树）
      let matched = false;
      for (let j = 0; j < nodeB.children.length; j++) {
        if (!usedB.has(j) && cA.hash === nodeB.children[j].hash) {
          markAll(cA, result.skippedIds);
          markAll(nodeB.children[j], result.skippedIds);
          countNodes(cA, () => result.nodesSkipped++);
          countNodes(nodeB.children[j], () => result.nodesSkipped++);
          usedB.add(j);
          matched = true;
          break;
        }
      }
      if (matched) continue;

      // 再尝试 maxKey 匹配（键范围对齐的不同子树）
      const maxA = cA.entries[cA.entries.length - 1].key;
      for (let j = 0; j < nodeB.children.length; j++) {
        if (!usedB.has(j)) {
          const maxB = nodeB.children[j].entries[nodeB.children[j].entries.length - 1].key;
          if (maxA === maxB) {
            walkDiff(cA, nodeB.children[j], result);
            usedB.add(j);
            matched = true;
            break;
          }
        }
      }
      if (!matched) {
        markAll(cA, result.comparedIds);
        countNodes(cA, () => result.nodesCompared++);
      }
    }

    for (let j = 0; j < nodeB.children.length; j++) {
      if (!usedB.has(j)) {
        markAll(nodeB.children[j], result.comparedIds);
        countNodes(nodeB.children[j], () => result.nodesCompared++);
      }
    }
  }
}

function countNodes(node: ProllyNode, cb: (n: ProllyNode) => void): void {
  cb(node);
  for (const child of node.children) countNodes(child, cb);
}
