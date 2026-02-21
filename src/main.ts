// ============================================================
// 主应用：交互式 Prolly Tree 学习演示
// ============================================================

import { ProllyTree, diff, getBoundaryInfo, fnv1a, isBoundary, type ProllyNode } from "./prolly-tree";
import { renderTree, renderChunking } from "./renderer";
import "./style.css";

// --- 演示数据 ---

const FRUITS: [string, string][] = [
  ["apple", "苹果"],
  ["banana", "香蕉"],
  ["cherry", "樱桃"],
  ["date", "椰枣"],
  ["elderberry", "接骨木"],
  ["fig", "无花果"],
  ["grape", "葡萄"],
  ["honeydew", "蜜瓜"],
  ["kiwi", "猕猴桃"],
  ["lemon", "柠檬"],
  ["mango", "芒果"],
  ["nectarine", "油桃"],
  ["orange", "橙子"],
  ["papaya", "木瓜"],
  ["quince", "榅桲"],
];

// 用于 Diff 演示的更大数据集（30 项，可产生 9 个叶子块）
const FRUITS_LARGE: [string, string][] = [
  ["apple", "苹果"], ["apricot", "杏"], ["banana", "香蕉"], ["blueberry", "蓝莓"],
  ["cherry", "樱桃"], ["coconut", "椰子"], ["date", "椰枣"], ["dragonfruit", "火龙果"],
  ["elderberry", "接骨木"], ["fig", "无花果"], ["grape", "葡萄"], ["guava", "番石榴"],
  ["honeydew", "蜜瓜"], ["jackfruit", "菠萝蜜"], ["kiwi", "猕猴桃"], ["lemon", "柠檬"],
  ["lychee", "荔枝"], ["mango", "芒果"], ["nectarine", "油桃"], ["orange", "橙子"],
  ["papaya", "木瓜"], ["peach", "桃子"], ["pear", "梨"], ["pineapple", "菠萝"],
  ["plum", "李子"], ["pomegranate", "石榴"], ["quince", "榅桲"], ["raspberry", "覆盆子"],
  ["strawberry", "草莓"], ["watermelon", "西瓜"],
];

// --- 工具函数 ---

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function $(sel: string): HTMLElement {
  return document.querySelector(sel)!;
}

// --- Tab 切换 ---

function initTabs(): void {
  const tabBtns = document.querySelectorAll<HTMLElement>(".tab-btn");
  const tabPanels = document.querySelectorAll<HTMLElement>(".tab-panel");

  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab!;
      tabBtns.forEach((b) => b.classList.remove("active"));
      tabPanels.forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      $(`#panel-${target}`).classList.add("active");
    });
  });
}

// ============================================================
// Demo 1: 基础探索
// ============================================================

function initExplorer(): void {
  let tree = new ProllyTree(2);
  const keyInput = $("#explorer-key") as HTMLInputElement;
  const valInput = $("#explorer-val") as HTMLInputElement;
  const bitsInput = $("#explorer-bits") as HTMLInputElement;
  const bitsLabel = $("#explorer-bits-label");

  function render(): void {
    // 渲染树
    $("#explorer-tree").innerHTML = renderTree(tree.root);

    // 渲染条目列表
    const entries = tree.allEntries();
    let listHtml = "";
    if (entries.length === 0) {
      listHtml = '<div class="empty-hint">还没有数据，在上方添加键值对开始探索</div>';
    } else {
      for (const [k, v] of entries) {
        listHtml += `<div class="entry-item">
          <span class="entry-key">${k}</span>
          <span class="entry-val">${v}</span>
          <button class="btn-sm btn-danger" data-key="${k}">删除</button>
        </div>`;
      }
    }
    $("#explorer-entries").innerHTML = listHtml;

    // 统计信息
    const stats = tree.root
      ? `${entries.length} 条记录 · 根哈希: <code>${tree.root.hash}</code>`
      : "空树";
    $("#explorer-stats").innerHTML = stats;

    // 绑定删除按钮
    document.querySelectorAll<HTMLElement>("#explorer-entries .btn-danger").forEach((btn) => {
      btn.addEventListener("click", () => {
        tree.delete(btn.dataset.key!);
        render();
      });
    });
  }

  // 添加按钮
  $("#explorer-add").addEventListener("click", () => {
    const key = keyInput.value.trim();
    const val = valInput.value.trim();
    if (!key) return;
    tree.put(key, val || key);
    keyInput.value = "";
    valInput.value = "";
    keyInput.focus();
    render();
  });

  // 回车添加
  keyInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("#explorer-add").click();
  });
  valInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("#explorer-add").click();
  });

  // 快速填充
  $("#explorer-fill").addEventListener("click", () => {
    tree = new ProllyTree(tree.targetBits);
    for (const [k, v] of FRUITS.slice(0, 10)) tree.put(k, v);
    render();
  });

  // 清空
  $("#explorer-clear").addEventListener("click", () => {
    tree = new ProllyTree(tree.targetBits);
    render();
  });

  // targetBits 调节
  bitsInput.addEventListener("input", () => {
    const bits = parseInt(bitsInput.value);
    bitsLabel.textContent = `${bits}（平均块大小 ≈ ${1 << bits}）`;
    const entries = tree.allEntries();
    tree = new ProllyTree(bits);
    for (const [k, v] of entries) tree.put(k, v);
    render();
  });

  render();
}

// ============================================================
// Demo 2: 历史无关性
// ============================================================

function initHistoryIndependence(): void {
  const data = FRUITS.slice(0, 12);

  function run(): void {
    const order1 = [...data]; // 字母序
    const order2 = shuffle(data); // 随机序

    // 按不同顺序插入
    const tree1 = new ProllyTree(2);
    for (const [k, v] of order1) tree1.put(k, v);

    const tree2 = new ProllyTree(2);
    for (const [k, v] of order2) tree2.put(k, v);

    // 渲染插入顺序
    $("#hi-order1").innerHTML = order1.map(([k]) => `<span class="order-tag">${k}</span>`).join(" → ");
    $("#hi-order2").innerHTML = order2.map(([k]) => `<span class="order-tag">${k}</span>`).join(" → ");

    // 渲染树
    $("#hi-tree1").innerHTML = renderTree(tree1.root);
    $("#hi-tree2").innerHTML = renderTree(tree2.root);

    // 比较根哈希
    const hash1 = tree1.root?.hash ?? "(空)";
    const hash2 = tree2.root?.hash ?? "(空)";
    const match = hash1 === hash2;

    $("#hi-result").innerHTML = `
      <div class="hash-compare ${match ? "match" : "mismatch"}">
        <div class="hash-row">
          <span class="hash-label">树 A 根哈希：</span>
          <code>${hash1}</code>
        </div>
        <div class="hash-row">
          <span class="hash-label">树 B 根哈希：</span>
          <code>${hash2}</code>
        </div>
        <div class="hash-verdict">
          ${match ? "✅ 完全一致！不同的插入顺序产生了相同的树结构" : "❌ 不一致（不应发生）"}
        </div>
      </div>
    `;
  }

  $("#hi-run").addEventListener("click", run);
  run();
}

// ============================================================
// Demo 3: 高效 Diff
// ============================================================

function initDiff(): void {
  function run(): void {
    // 树 A：30 种水果的完整数据
    const treeA = ProllyTree.fromEntries(FRUITS_LARGE, 2);

    // 树 B：仅修改 orange 的值（橙子 → 血橙）
    // 这是一个极其局部的改动，只影响包含 orange 的那一个叶子块
    const dataB: [string, string][] = FRUITS_LARGE.map(
      ([k, v]) => (k === "orange" ? [k, "血橙"] : [k, v]) as [string, string]
    );
    const treeB = ProllyTree.fromEntries(dataB, 2);

    // 计算 diff
    const result = diff(treeA, treeB);

    // 渲染两棵树（带颜色标注）
    $("#diff-tree-a").innerHTML =
      '<div class="tree-label">树 A（原始）</div>' +
      renderTree(treeA.root, {
        highlightIds: result.comparedIds,
        dimIds: result.skippedIds,
      });
    $("#diff-tree-b").innerHTML =
      '<div class="tree-label">树 B（修改后）</div>' +
      renderTree(treeB.root, {
        highlightIds: result.comparedIds,
        dimIds: result.skippedIds,
      });

    // 统计
    const totalA = countAllNodes(treeA.root);
    const totalB = countAllNodes(treeB.root);
    const total = totalA + totalB;

    $("#diff-stats").innerHTML = `
      <div class="diff-stat">
        <div class="stat-item">
          <span class="stat-num">${total}</span>
          <span class="stat-label">总节点数</span>
        </div>
        <div class="stat-item highlight-red">
          <span class="stat-num">${result.nodesCompared}</span>
          <span class="stat-label">需检查（红色）</span>
        </div>
        <div class="stat-item highlight-green">
          <span class="stat-num">${result.nodesSkipped}</span>
          <span class="stat-label">直接跳过（绿色）</span>
        </div>
        <div class="stat-item">
          <span class="stat-num">${total > 0 ? Math.round((result.nodesSkipped / total) * 100) : 0}%</span>
          <span class="stat-label">节省比例</span>
        </div>
      </div>
    `;

    // 变更列表
    let changesHtml = "";
    for (const c of result.changes) {
      const icon = c.type === "added" ? "➕" : c.type === "removed" ? "➖" : "✏️";
      const cls = `change-${c.type}`;
      let detail = "";
      if (c.type === "added") detail = `→ ${c.newValue}`;
      else if (c.type === "removed") detail = `← ${c.oldValue}`;
      else detail = `${c.oldValue} → ${c.newValue}`;

      changesHtml += `<div class="change-item ${cls}">
        <span class="change-icon">${icon}</span>
        <span class="change-key">${c.key}</span>
        <span class="change-detail">${detail}</span>
      </div>`;
    }
    $("#diff-changes").innerHTML = changesHtml || '<div class="empty-hint">没有差异</div>';
  }

  run();
}

function countAllNodes(node: ProllyNode | null): number {
  if (!node) return 0;
  let count = 1;
  for (const c of node.children) count += countAllNodes(c);
  return count;
}

// ============================================================
// Demo 4: 概率性分块
// ============================================================

function initChunking(): void {
  const bitsInput = $("#chunk-bits") as HTMLInputElement;
  const bitsLabel = $("#chunk-bits-label");

  // --- 分块动画状态（在 render 之前声明，因为 render 会调用 resetAnim） ---

  const CHUNK_COLORS = ["#3b82f6", "#8b5cf6", "#f59e0b", "#10b981", "#ef4444", "#ec4899"];
  let animTimer: number | null = null;
  let animStep = -1;

  function getAnimData() {
    const bits = parseInt(bitsInput.value);
    const data = FRUITS.slice(0, 12).sort((a, b) => a[0].localeCompare(b[0]));
    return { bits, entries: data.map(([key, value]) => ({ key, value })) };
  }

  function resetAnim(): void {
    if (animTimer !== null) { clearInterval(animTimer); animTimer = null; }
    animStep = -1;
    const { entries } = getAnimData();

    const entriesEl = $("#anim-entries");
    entriesEl.innerHTML = entries.map((e, i) =>
      `<div class="anim-entry waiting" id="anim-e-${i}">
        <div class="anim-entry-key">${e.key}</div>
        <div class="anim-entry-val">${e.value}</div>
      </div>`
    ).join("");

    $("#anim-chunks").innerHTML = '<div class="anim-chunk-label">已完成的块：（等待开始）</div>';
    $("#anim-hash-detail").innerHTML = "";
    $("#anim-narration").innerHTML = '<span class="narr-idle">点击「开始动画」或「单步」开始逐条处理</span>';
    $("#anim-start").textContent = "▶ 开始动画";
  }

  function render(): void {
    const bits = parseInt(bitsInput.value);
    bitsLabel.textContent = `${bits}（平均块大小 ≈ ${1 << bits}）`;

    const data = FRUITS.slice(0, 12).sort((a, b) => a[0].localeCompare(b[0]));
    const entries = data.map(([key, value]) => ({ key, value }));
    const info = getBoundaryInfo(entries, bits);

    $("#chunk-viz").innerHTML = renderChunking(info, bits);

    const tree = ProllyTree.fromEntries(
      data.map(([k, v]) => [k, v]),
      bits
    );
    $("#chunk-tree").innerHTML = renderTree(tree.root);

    resetAnim();
  }

  bitsInput.addEventListener("input", render);
  render();

  function runOneStep(): boolean {
    const { bits, entries } = getAnimData();
    const mask = (1 << bits) - 1;
    const n = entries.length;

    animStep++;
    if (animStep >= n) {
      // 动画结束
      finishAnim(bits, entries);
      return false;
    }

    const i = animStep;
    const entry = entries[i];
    const hashVal = fnv1a(entry.key + ":" + entry.value);
    const lowBits = (hashVal & mask);
    const isBnd = lowBits === mask && i < n - 1;
    const isLast = i === n - 1;
    const binaryStr = hashVal.toString(2).padStart(32, "0");
    const hexStr = "0x" + hashVal.toString(16).padStart(8, "0");

    // 高亮低位
    const highPart = binaryStr.slice(0, 32 - bits);
    const lowPart = binaryStr.slice(32 - bits);

    // 更新条目视觉状态
    for (let j = 0; j <= i; j++) {
      const el = document.getElementById(`anim-e-${j}`);
      if (!el) continue;
      el.classList.remove("waiting", "active", "processed", "boundary");
      if (j < i) {
        // 回溯找到此条目属于第几个块
        let chunkIdx = 0;
        for (let k = 0; k < j; k++) {
          const h = fnv1a(entries[k].key + ":" + entries[k].value);
          if (isBoundary(h, bits) && k < n - 1) chunkIdx++;
        }
        el.classList.add("processed");
        el.style.borderBottomColor = CHUNK_COLORS[chunkIdx % CHUNK_COLORS.length];
      } else {
        el.classList.add("active");
      }
    }

    // 叙述
    const narr = $("#anim-narration");
    if (isBnd) {
      narr.innerHTML = `<span class="narr-step">第 ${i + 1}/${n} 步</span> 处理 <strong>${entry.key}</strong> → 哈希低 ${bits} 位 = <code class="narr-hit">${lowPart}</code> = 全1 → <strong class="narr-hit">✂️ 命中边界！在此切分</strong>`;
    } else if (isLast) {
      narr.innerHTML = `<span class="narr-step">第 ${i + 1}/${n} 步</span> 处理 <strong>${entry.key}</strong> → 最后一个条目，自动结束当前块`;
    } else {
      narr.innerHTML = `<span class="narr-step">第 ${i + 1}/${n} 步</span> 处理 <strong>${entry.key}</strong> → 哈希低 ${bits} 位 = <code class="narr-miss">${lowPart}</code> ≠ <code>${"1".repeat(bits)}</code> → 继续累积到当前块`;
    }

    // 哈希详情
    $("#anim-hash-detail").innerHTML = `
      <div class="hash-detail-row">
        <span class="hash-detail-label">输入：</span>
        <code>"${entry.key}:${entry.value}"</code>
      </div>
      <div class="hash-detail-row">
        <span class="hash-detail-label">FNV-1a：</span>
        <code>${hexStr}</code>
      </div>
      <div class="hash-detail-row">
        <span class="hash-detail-label">二进制：</span>
        <code class="hash-binary"><span class="bits-high">${highPart}</span><span class="${isBnd ? "bits-hit" : "bits-low"}">${lowPart}</span></code>
      </div>
      <div class="hash-detail-row">
        <span class="hash-detail-label">判定：</span>
        <code class="narr-miss">${lowPart}</code> ${isBnd ? "==" : "!="} <code class="narr-hit">${"1".repeat(bits)}</code>
        → ${isBnd ? '<span class="narr-hit">✂️ 切分！</span>' : isLast ? "末尾自动结束" : "不切分，继续"}
      </div>
    `;

    // 更新已完成的块显示
    updateChunksDisplay(i, bits, entries);

    // 边界命中：给当前条目加动画
    if (isBnd) {
      const el = document.getElementById(`anim-e-${i}`);
      if (el) {
        el.classList.remove("active");
        el.classList.add("boundary");
      }
    }

    if (isLast) {
      // 标记最后条目
      const el = document.getElementById(`anim-e-${i}`);
      if (el) {
        el.classList.remove("active");
        el.classList.add("processed");
        let chunkIdx = 0;
        for (let k = 0; k < i; k++) {
          const h = fnv1a(entries[k].key + ":" + entries[k].value);
          if (isBoundary(h, bits) && k < n - 1) chunkIdx++;
        }
        el.style.borderBottomColor = CHUNK_COLORS[chunkIdx % CHUNK_COLORS.length];
      }
      finishAnim(bits, entries);
      return false;
    }

    return true; // 还有更多步骤
  }

  function updateChunksDisplay(currentIdx: number, bits: number, entries: { key: string; value: string }[], finished = false) {
    const n = entries.length;
    const completedChunks: { key: string; value: string }[][] = [];
    let currentChunk: { key: string; value: string }[] = [];

    for (let k = 0; k <= currentIdx; k++) {
      currentChunk.push(entries[k]);
      const h = fnv1a(entries[k].key + ":" + entries[k].value);
      if (isBoundary(h, bits) && k < n - 1) {
        completedChunks.push(currentChunk);
        currentChunk = [];
      }
    }

    // 动画结束时，最后一个累积中的块也算完成
    if (finished && currentChunk.length > 0) {
      completedChunks.push(currentChunk);
      currentChunk = [];
    }

    let html = '<div class="anim-chunk-label">已完成的块：</div><div class="anim-chunks-row">';

    completedChunks.forEach((chunk, ci) => {
      const color = CHUNK_COLORS[ci % CHUNK_COLORS.length];
      html += `<div class="anim-chunk-box" style="border-color: ${color}">
        <div class="anim-chunk-idx" style="background: ${color}">块 ${ci}</div>
        <div class="anim-chunk-keys">${chunk.map(e => e.key).join(", ")}</div>
        <div class="anim-chunk-size">${chunk.length} 条</div>
      </div>`;
    });

    // 当前正在累积的块
    if (currentChunk.length > 0) {
      const ci = completedChunks.length;
      const color = CHUNK_COLORS[ci % CHUNK_COLORS.length];
      html += `<div class="anim-chunk-box building" style="border-color: ${color}">
        <div class="anim-chunk-idx" style="background: ${color}">块 ${ci}<span class="building-dot">…</span></div>
        <div class="anim-chunk-keys">${currentChunk.map(e => e.key).join(", ")}</div>
        <div class="anim-chunk-size">${currentChunk.length} 条（累积中）</div>
      </div>`;
    }

    html += "</div>";
    $("#anim-chunks").innerHTML = html;
  }

  function finishAnim(bits: number, entries: { key: string; value: string }[]) {
    if (animTimer !== null) { clearInterval(animTimer); animTimer = null; }
    $("#anim-start").textContent = "▶ 开始动画";

    // 标记所有条目为完成状态
    const n = entries.length;
    let chunkIdx = 0;
    for (let k = 0; k < n; k++) {
      const el = document.getElementById(`anim-e-${k}`);
      if (el) {
        el.classList.remove("waiting", "active", "boundary");
        el.classList.add("processed");
        el.style.borderBottomColor = CHUNK_COLORS[chunkIdx % CHUNK_COLORS.length];
      }
      const h = fnv1a(entries[k].key + ":" + entries[k].value);
      if (isBoundary(h, bits) && k < n - 1) chunkIdx++;
    }

    // 最终块显示
    updateChunksDisplay(n - 1, bits, entries, true);

    // 更新叙述
    const totalChunks = chunkIdx + 1;
    $("#anim-narration").innerHTML = `<span class="narr-done">✅ 分块完成！${n} 个条目分成了 ${totalChunks} 个块。</span>`;
  }

  // 按钮事件
  $("#anim-start").addEventListener("click", () => {
    if (animTimer !== null) {
      // 正在播放 → 暂停
      clearInterval(animTimer);
      animTimer = null;
      $("#anim-start").textContent = "▶ 继续";
      return;
    }

    if (animStep >= getAnimData().entries.length - 1) {
      resetAnim();
    }

    $("#anim-start").textContent = "⏸ 暂停";
    const speed = parseInt(($("#anim-speed") as HTMLInputElement).value);
    animTimer = window.setInterval(() => {
      if (!runOneStep()) {
        if (animTimer !== null) { clearInterval(animTimer); animTimer = null; }
      }
    }, speed);
  });

  $("#anim-step").addEventListener("click", () => {
    if (animTimer !== null) { clearInterval(animTimer); animTimer = null; }
    $("#anim-start").textContent = "▶ 继续";
    if (animStep >= getAnimData().entries.length - 1) {
      resetAnim();
    }
    runOneStep();
  });

  $("#anim-reset").addEventListener("click", resetAnim);

  const speedInput = $("#anim-speed") as HTMLInputElement;
  speedInput.addEventListener("input", () => {
    $("#anim-speed-label").textContent = speedInput.value + "ms";
    if (animTimer !== null) {
      clearInterval(animTimer);
      const speed = parseInt(speedInput.value);
      animTimer = window.setInterval(() => {
        if (!runOneStep()) {
          if (animTimer !== null) { clearInterval(animTimer); animTimer = null; }
        }
      }, speed);
    }
  });
}

// ============================================================
// 启动
// ============================================================

document.addEventListener("DOMContentLoaded", () => {
  initTabs();
  initExplorer();
  initHistoryIndependence();
  initDiff();
  initChunking();
});
