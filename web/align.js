import { applyStages } from "./stages.js";
import { app } from "../../scripts/app.js";
import { groupItems, layout, liveLayout, measureGroups } from "./layout.js";
import { plan, samePlan } from "./smart.js";
import { installGuides } from "./guides.js";
import { installToolbar } from "./toolbar.js";
import { gallery, restore, snapshot, parseSnapshot, readEntries } from "./tools.js";

const command = "YF.Align.Open";
const sections = [
    ["对齐", { startX: "左对齐", centerX: "水平居中", endX: "右对齐",
               startY: "顶对齐", centerY: "垂直居中", endY: "底对齐" }],
    ["分布", { evenX: "水平等距", evenY: "垂直等距", gapX: "应用水平间距", gapY: "应用垂直间距" }],
    ["尺寸", { width: "等宽", height: "等高", size: "等宽高" }],
    ["排列", { lineX: "横向排列", lineY: "纵向排列", grid: "网格排列" }],
];

function selected() {
    const items = [...app.canvas.selectedItems];
    const groups = items.filter(n => typeof n.recomputeInsideNodes === "function");
    return groups.length ? groups : items.filter(n => n.graph === app.canvas.graph &&
        typeof n.setSize === "function" && typeof n.measure === "function");
}

const panel = document.createElement("div");
panel.id = "yf-align";
panel.popover = "auto";
panel.innerHTML = `
<style>
#yf-align {
    position:fixed; inset:auto; margin:0; padding:14px; box-sizing:border-box;
    width:min(320px, 96vw); max-height:94vh; overflow:auto;
    border:1px solid var(--border-color,#555); border-radius:14px;
    background:linear-gradient(var(--comfy-menu-bg,#252525) 0 100%),var(--bg-color,#252525);
    color:var(--input-text,#eee);
    font:13px/1.5 system-ui,sans-serif; box-shadow:0 10px 32px #0004;
}
#yf-align header, #yf-align section {display:flex;align-items:center;justify-content:space-between;gap:6px}
#yf-align section {margin:10px 0 4px;opacity:.8;font-size:12px}
#yf-align article {display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
#yf-align button, #yf-align input {
    color:inherit;background:var(--comfy-input-bg,#393939);border:0;border-radius:6px;
    padding:7px 2px;font:inherit;text-align:center;cursor:pointer;
}
#yf-align input {width:100%;cursor:text;margin-top:3px}
#yf-align .ranges {grid-template-columns:1fr;gap:2px}
#yf-align .ranges label {display:grid;grid-template-columns:56px 1fr 42px;align-items:center;gap:8px;min-height:30px}
#yf-align .ranges input {appearance:auto;cursor:pointer;accent-color:#5285de;background:none;padding:0;margin:0;min-width:0;touch-action:none}
#yf-align output {font-variant-numeric:tabular-nums;text-align:center;background:#8882;border-radius:5px;padding:2px}
#yf-align button:hover {background:#5285de;color:white}
#yf-align header button {width:26px;padding:2px}
#yf-align footer {font-size:11px;opacity:.7;margin-top:10px}
#yf-align select {width:100%;background:var(--comfy-input-bg,#393939);color:inherit;border:0;border-radius:6px;padding:7px}
#yf-align button:disabled {opacity:.38;cursor:default;background:transparent}
#yf-align [hidden] {display:none!important}
#yf-align strong {border-left:3px solid #609bff;padding-left:8px}
#yf-align small {font-size:12px;opacity:.75}
#yf-align .locks {grid-template-columns:1fr 1fr;margin-top:10px}
#yf-align nav, #yf-align .smart {display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:10px}
#yf-align nav button[aria-pressed="true"] {background:#396bc2;color:white}
#yf-align .smart button {padding:11px 3px}
#yf-align .smart .styles {grid-column:1/-1;display:flex;gap:3px;background:#8882;padding:3px;border-radius:8px}
#yf-align .styles button {flex:1;background:transparent;padding:7px 2px}
#yf-align .styles button[aria-pressed=true] {background:#396bc2;color:white}
#yf-align .scope[aria-pressed=true] {box-shadow:inset 0 0 0 1px #609bff}
#yf-align .legend {grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px}
#yf-align .legend span {padding:3px 7px;border-radius:4px;font-size:12px;color:white}
#yf-align .smart p {grid-column:1/-1;font-size:12px;line-height:1.7;opacity:.8;margin:6px 0}
#yf-align .preview {grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:5px}
#yf-align .preview canvas {grid-column:1/-1;width:100%;background:#161c29;border-radius:8px}
#yf-align .preview button:last-child {background:#396bc2;color:white}
#yf-align nav {grid-template-columns:repeat(3,1fr)}
#yf-align header {cursor:move;touch-action:none;user-select:none}
#yf-align button {transition:background .14s ease}
#yf-align .tools article {grid-template-columns:1fr 1fr}
#yf-align .tools input {box-sizing:border-box;min-width:0;padding:6px;text-align:left}
#yf-align .tools select {margin-bottom:5px}
#yf-align .tools section {border-top:1px solid var(--border-color,#555);padding-top:8px}
#yf-align .tools .save {grid-template-columns:2fr 1fr;align-items:end;margin-top:4px}
#yf-align .tools .save button {background:#396bc2;color:white}
#yf-align .icons {grid-template-columns:repeat(6,1fr);gap:3px}
#yf-align .icons button {display:grid;place-items:center}
#yf-align .icons svg {width:21px;height:21px}
#yf-align .transfer {margin-top:5px}
</style>
<header><strong>YF · 节点排版</strong><button autofocus aria-label="关闭">×</button></header>
<nav><button aria-pressed="true">基础排版</button><button aria-pressed="false">智能布局</button><button aria-pressed="false">布局工具</button></nav>
<section>对齐基准<small></small></section>
<select aria-label="对齐基准"></select>
<section>排列参数</section>
<article class="ranges">
<label>水平间距<input aria-label="水平间距" type="range" min="0" max="400" value="80"><output>80</output></label>
<label>垂直间距<input aria-label="垂直间距" type="range" min="0" max="400" value="40"><output>40</output></label>
<label>网格列数<input aria-label="网格列数" type="range" min="1" max="16" value="3"><output>3</output></label>
</article>`;

panel.querySelector("button").onclick = () => panel.hidePopover();
const header = panel.querySelector("header");
header.onpointerdown = event => {
    if (event.button || event.target.closest("button")) return;
    const { left, top } = panel.getBoundingClientRect();
    header.setPointerCapture(event.pointerId);
    header.onpointermove = move => {
        panel.style.left = Math.max(0, Math.min(innerWidth - panel.offsetWidth, left + move.clientX - event.clientX)) + "px";
        panel.style.top = Math.max(0, Math.min(innerHeight - panel.offsetHeight, top + move.clientY - event.clientY)) + "px";
    };
    header.onlostpointercapture = () => header.onpointermove = null;
};
const inputs = [...panel.querySelectorAll("input")];
const anchor = panel.querySelector("select");
const status = document.createElement("footer");
const controls = new Map();
const locks = document.createElement("article");
locks.className = "locks";
locks.innerHTML = '<button></button><button></button>';
const [pin, sizeLock] = locks.children;
const fit = document.createElement("article");
fit.style.gridTemplateColumns = "1fr 1fr";
fit.innerHTML = '<label>分组留白<input type="number" min="0" value="30" required></label><button>适应内容</button>';
const padding = fit.querySelector("input");

let gridSelection, drag;
function setRange(input, value) {
    if (value > Number(input.max)) input.max = value;
    input.value = value;
    input.nextElementSibling.value = input.value;
}

function finishRange() {
    if (!drag) return;
    const { canvas, graph, grid, items } = drag;
    drag = null;
    graph.afterChange();
    canvas.emitAfterChange();
    canvas.setDirty(true, true);
    gridSelection = grid ? new Set(items) : null;
    status.textContent = (grid ? "网格排列" : "间距已更新") + " · Ctrl + Z 撤销";
}

inputs.forEach((input, i) => {
    input.oninput = () => {
        setRange(input, input.valueAsNumber);
        if (!smart.hidden) {
            if (updatePreview) updatePreview();
            else status.textContent = "间距已更新，选择智能布局操作预览";
            return;
        }
        if (!tools.hidden) return;
        const canvas = app.canvas;
        const graph = canvas.graph;
        if (drag && (drag.graph !== graph || drag.input !== input || canvas.state.readOnly)) finishRange();
        if (canvas.state.readOnly) {
            status.textContent = "画布当前为只读";
            return;
        }
        if (!drag) {
            clearGhost();
            const items = selected();
            const nodes = items[0]?.recomputeInsideNodes ? groupItems(items) : items;
            if (!nodes || nodes.filter(n => !n.pinned).length < 2) {
                status.textContent = nodes ? "参数已更新 · 选择两个以上可移动项即可实时排版" : "分组存在共用成员，请分开选择";
                return;
            }
            const grid = i === 2 || (gridSelection?.size === items.length && items.every(n => gridSelection.has(n)));
            const move = liveLayout(nodes, grid ? "grid" : i ? "gapY" : "gapX");
            canvas.emitBeforeChange();
            graph.beforeChange();
            drag = { canvas, graph, input, items, grid, move };
        }
        const [x, y, cols] = inputs.map(el => el.valueAsNumber);
        try {
            drag.move([x, y], cols);
            canvas.setDirty(true, true);
        } catch (error) {
            finishRange();
            throw error;
        }
    };
    input.onchange = input.onblur = input.onpointercancel = finishRange;
    input.onpointerup = () => {
        finishRange();
        input.blur();
    };
    input.onkeydown = event => {
        if (event.ctrlKey || event.metaKey) return;
        if (event.key.startsWith("Arrow")) event.stopPropagation();
    };
});
panel.addEventListener("beforetoggle", finishRange);
window.addEventListener("blur", finishRange);

function refresh() {
    const items = selected();
    inputs[2].max = Math.max(16, items.length, inputs[2].valueAsNumber);
    const groups = !!items[0]?.recomputeInsideNodes;
    const previous = anchor.value;
    const options = document.createDocumentFragment();
    options.append(new Option("选区边界", ""));
    for (const item of items) {
        options.append(new Option("#" + item.id + " · " + item.title + (item.pinned ? " 🔒" : ""), String(item.id)));
    }
    anchor.replaceChildren(options);
    anchor.value = items.some(item => String(item.id) === previous) ? previous : "";
    panel.querySelector("small").textContent = items.length + (groups ? " 个分组" : " 个节点");
    fit.hidden = !groups || !smart.hidden || !tools.hidden;
    sizeLock.hidden = groups;
    pin.textContent = items.every(n => n.pinned) ? "解除固定" : "固定位置与尺寸";
    pin.disabled = !items.length;
    sizeLock.disabled = !items.length;
    sizeLock.textContent = items.every(n => n.flags.yfSizeLocked) ? "解除尺寸保护" : "保护排版尺寸";
    sizeLock.title = "仅阻止 YF 批量调整尺寸，仍可手动缩放";
    for (const [action, button] of controls) {
        button.disabled = items.length < 2 || (groups && ["size", "width", "height"].includes(action));
    }
    return items;
}

function change(label, apply) {
    finishRange();
    const canvas = app.canvas;
    if (canvas.state.readOnly) {
        status.textContent = "画布当前为只读";
        return;
    }
    canvas.emitBeforeChange();
    canvas.graph.beforeChange();
    try {
        apply();
    } finally {
        canvas.graph.afterChange();
        canvas.emitAfterChange();
        canvas.setDirty(true, true);
    }
    canvas.canvas.focus({ preventScroll: true });
    refresh();
    status.textContent = label + " · Ctrl + Z 撤销";
}

pin.onclick = () => {
    const items = selected();
    const fixed = !items.every(n => n.pinned);
    change(pin.textContent, () => items.forEach(n => n.pin(fixed)));
};
sizeLock.onclick = () => {
    const nodes = selected();
    const protect = !nodes.every(n => n.flags.yfSizeLocked);
    change(sizeLock.textContent, () => {
        for (const node of nodes) {
            if (protect) node.flags.yfSizeLocked = true;
            else delete node.flags.yfSizeLocked;
        }
    });
};
fit.querySelector("button").onclick = () => {
    if (!padding.reportValidity()) return;
    const groups = selected().filter(g => g.recomputeInsideNodes && !g.pinned);
    measureGroups(groups);
    groups.sort((a, b) => a.children.size - b.children.size);
    change("适应内容", () => {
        for (const group of groups) {
            if (group.children.size) group.resizeTo([...group.children], padding.valueAsNumber);
        }
    });
};
const ghost = document.createElement("canvas");
ghost.style.cssText = "position:fixed;pointer-events:none;z-index:1000";
const clearGhost = () => ghost.remove();
panel.addEventListener("beforetoggle", clearGhost);
window.addEventListener("resize", clearGhost);

function previewAlignment(action, anchorId = anchor.value) {
    const items = selected();
    const targets = items[0]?.recomputeInsideNodes ? groupItems(items) : items;
    if (!targets?.length) return;
    const { canvas, ds } = app.canvas;
    const rect = canvas.getBoundingClientRect();
    ghost.width = rect.width;
    ghost.height = rect.height;
    ghost.style.left = rect.left + "px";
    ghost.style.top = rect.top + "px";
    const ctx = ghost.getContext("2d");
    ctx.scale(ds.scale, ds.scale);
    ctx.translate(...ds.offset);
    ctx.lineWidth = 2 / ds.scale;
    ctx.strokeStyle = "#68bcff";
    ctx.fillStyle = "#409aff33";
    ctx.setLineDash([6 / ds.scale, 3 / ds.scale]);
    layout(targets, action, [0, 0], 1, anchorId, ([x, y, w, h], [dx, dy]) => {
        ctx.fillRect(x + dx, y + dy, w, h);
        ctx.strokeRect(x + dx, y + dy, w, h);
    });
    document.body.append(ghost);
}

for (const [title, actions] of sections) {
    const heading = document.createElement("section");
    heading.textContent = title;
    const row = document.createElement("article");
    if (title === "对齐") row.className = "icons";
    if (title === "分布") row.style.gridTemplateColumns = "repeat(2,1fr)";
    for (const [action, label] of Object.entries(actions)) {
        const button = document.createElement("button");
        controls.set(action, button);
        button.textContent = label;
        if (title === "对齐") {
            const edge = action.startsWith("start") ? 3 : action.startsWith("end") ? 21 : 12;
            const origin = w => edge === 3 ? edge : edge === 21 ? edge - w : edge - w / 2;
            button.title = label + " · 悬停预览";
            button.setAttribute("aria-label", label);
            button.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <g transform="${action.endsWith("Y") ? "matrix(0 1 1 0 0 0)" : ""}">
                <path stroke="currentColor" stroke-width="1.5" d="M${edge} 2v20"/>
                <rect x="${origin(16)}" y="5" width="16" height="5" rx="1.3"/>
                <rect x="${origin(10)}" y="14" width="10" height="5" rx="1.3"/></g></svg>`;
            button.onpointerenter = () => { if (!button.disabled) previewAlignment(action); };
            button.onpointerleave = clearGhost;
        }
        button.onclick = () => {
            clearGhost();
            const items = selected();
            const nodes = items[0]?.recomputeInsideNodes ? groupItems(items) : items;
            if (!nodes) {
                status.textContent = "分组存在共用成员，请分开选择";
                return;
            }
            if (nodes.length < 2) {
                status.textContent = "请选择至少两个同级节点或分组";
                return;
            }
            const required = action === "grid" ? inputs :
                /^(line|gap)/.test(action) ? [inputs[action.endsWith("X") ? 0 : 1]] : [];
            if (required.some(input => !input.reportValidity())) return;
            const [x, y, columns] = inputs.map(input => input.valueAsNumber);
            if (["size", "width", "height"].includes(action) &&
                nodes.filter(n => !n.pinned && !n.flags.yfSizeLocked && !n.flags.collapsed && n.resizable !== false).length < 2) {
                status.textContent = "至少需要两个可调整尺寸的节点";
                return;
            }
            const count = nodes.filter(n => !n.pinned ||
                (/^(start|center|end)/.test(action) && String(n.id) === anchor.value)).length;
            if (count < 2) {
                status.textContent = "可移动项不足，请检查固定状态或指定基准";
                return;
            }
            gridSelection = action === "grid" ? new Set(items) : null;
            change(label, () => layout(nodes, action, [x, y], columns, anchor.value));
        };
        row.append(button);
    }
    panel.append(heading, row);
}
panel.append(fit, locks);
const smart = document.createElement("div");
smart.className = "smart";
smart.hidden = true;
const tabs = panel.querySelectorAll("nav button");
const basic = [...panel.children].slice([...panel.children].indexOf(inputs[0].closest("article")) + 1);
function switchTab(active) {
    clearPreview();
    tabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(i === active)));
    for (const child of basic) child.hidden = !!active;
    smart.hidden = active !== 1;
    tools.hidden = active !== 2;
    inputs[2].parentElement.hidden = active === 1;
    gridSelection = null;
    anchor.hidden = active === 2;
    anchor.previousElementSibling.hidden = active === 2;
    refresh();
    status.textContent = active ? "默认从左向右排列 · Ctrl + Z 撤销" : "拖动即时排版 · 调整列数后按网格调间距";
    if (active === 2) {
        status.textContent = "快照按工作流编号保存在当前浏览器，预设跨工作流共用";
        for (const reload of lists) reload();
    }
    panel.scrollTop = 0;
}
tabs.forEach((tab, i) => tab.onclick = () => switchTab(i));
const preview = document.createElement("div");
preview.className = "preview";
preview.hidden = true;
preview.innerHTML = '<canvas width="580" height="260" aria-label="目标布局缩略图"></canvas><button>取消预览</button><button>应用布局</button>';
const [map, cancel, apply] = preview.children;
const legend = document.createElement("div");
legend.className = "legend";
map.after(legend);
let updatePreview;
function clearPreview() {
    smart.querySelector(".scope[aria-pressed=true]")?.setAttribute("aria-pressed", "false");
    updatePreview = null;
    preview.hidden = true;
    apply.onclick = null;
    hint.hidden = false;
}
cancel.onclick = () => {
    clearPreview();
    status.textContent = "已取消 · 画布未改变";
};
panel.addEventListener("input", event => {
    if (inputs.includes(event.target) || (event.target === anchor && !smart.hidden)) return;
    if (preview.hidden) return;
    clearPreview();
    status.textContent = "参数已改变，请重新预览";
});
panel.addEventListener("beforetoggle", clearPreview);

function drawPlan({ nodes, edges, frames = [] }) {
    const ctx = map.getContext("2d");
    const x = n => n.x + (n.dx || 0);
    const y = n => n.y + (n.dy || 0);
    const bounds = frames.length ? frames : nodes;
    const left = Math.min(...bounds.map(x)), top = Math.min(...bounds.map(y));
    const width = Math.max(...bounds.map(n => x(n) + n.w)) - left;
    const height = Math.max(...bounds.map(n => y(n) + n.h)) - top;
    const scale = Math.min((map.width - 36) / width, (map.height - 36) / height);
    ctx.resetTransform();
    ctx.clearRect(0, 0, map.width, map.height);
    ctx.translate((map.width - width * scale) / 2, (map.height - height * scale) / 2);
    ctx.scale(scale, scale);
    ctx.translate(-left, -top);
    ctx.lineWidth = 2 / scale;
    legend.replaceChildren();
    legend.hidden = !frames.length;
    for (const f of frames) {
        ctx.fillStyle = f.color+"55";
        ctx.strokeStyle = f.color;
        ctx.fillRect(f.x,f.y,f.w,f.h);
        ctx.strokeRect(f.x,f.y,f.w,f.h);
        const chip = document.createElement("span");
        chip.style.background = f.color;
        chip.textContent = f.title + " · " + f.members.length;
        chip.title = f.members.map(n => "#" + n.item.id + " " + (n.item.title || n.item.type)).join("\n");
        legend.append(chip);
    }
    for (const { from, to, source, target, link } of edges) {
        const a = source.getConnectionPos(false, link.origin_slot);
        const b = target.getConnectionPos(true, link.target_slot);
        ctx.beginPath();
        const ax = a[0]+(from.dx||0), ay = a[1]+(from.dy||0);
        const bx = b[0]+(to.dx||0), by = b[1]+(to.dy||0);
        const bend = Math.max(20, Math.abs(bx-ax)/2);
        ctx.strokeStyle = from.primary && to.parent === from ? "#52d5bc" : "#95a5c4";
        ctx.moveTo(ax,ay);
        ctx.bezierCurveTo(ax+bend,ay,bx-bend,by,bx,by);
        ctx.stroke();
    }
    for (const n of nodes) {
        ctx.fillStyle = n.frame?.color || (n.item.pinned ? "#59677e" : n.primary ? "#188775" : n.dx || n.dy ? "#477adc" : "#59677e");
        ctx.fillRect(x(n), y(n), n.w, n.h);
        if (n.w * scale > 65 && n.h * scale > 28) {
            ctx.fillStyle = "white";
            ctx.font = (20 / scale) + "px system-ui";
            ctx.fillText("#" + n.item.id, x(n) + 5 / scale, y(n) + 22 / scale, n.w - 10 / scale);
        }
    }
}

let layoutStyle = "stages";
const styles = document.createElement("div");
styles.className = "styles";
styles.setAttribute("role", "group");
styles.setAttribute("aria-label", "整理方式");
for (const [style, name] of Object.entries({stages:"按阶段分组", flow:"主线优先", classic:"经典分列"})) {
    const choice = document.createElement("button");
    choice.textContent = name;
    choice.setAttribute("aria-pressed", String(style === layoutStyle));
    choice.onclick = () => {
        layoutStyle = style;
        for (const item of styles.children) item.setAttribute("aria-pressed", String(item === choice));
        if (smart.querySelector(".scope[aria-pressed=true]")) updatePreview?.();
        else clearPreview();
    };
    styles.append(choice);
}
smart.append(styles);
anchor.addEventListener("change", () => { if (!smart.hidden) updatePreview?.(); });
const divider = document.createElement("section");
divider.style.gridColumn = "1/-1";
divider.textContent = "局部调整";
for (const [mode, label] of Object.entries({
    selected: "整理选区", all: "整理整张画布", up: "整理上游", down: "整理下游",
    parallel: "平行排列分支", chain: "拉直选区主链", similar: "整理相似分支",
    ports: "拉直选中连线", separate: "消除选区重叠",
})) {
    const button = document.createElement("button");
    button.textContent = label;
    const scope = ["selected","all","up","down"].includes(mode);
    if (scope) button.className = "scope";
    if (mode === "parallel") smart.append(divider);
    if (mode === "similar") {
        button.style.gridColumn = "1 / -1";
        button.title = "匹配选区中的重复节点链，未选中时检查全图未分组节点";
    }
    button.onclick = () => {
        clearPreview();
        if (scope) button.setAttribute("aria-pressed","true");
        updatePreview = () => button.click();
        if (!["ports", "chain"].includes(mode) && inputs.slice(mode === "separate" ? 1 : 0, 2).some(i => !i.reportValidity())) return;
        const compute = () => plan(app.canvas.graph, selected(), mode, inputs[0].valueAsNumber, inputs[1].valueAsNumber, anchor.value, layoutStyle);
        const result = compute();
        if (result.error || (!scope && !result.moves.length)) {
            status.textContent = result.error || "当前布局无需移动";
            return;
        }
        if (scope) divider.before(preview);
        else smart.append(preview);
        apply.disabled = !result.frames && !result.moves.length;
        apply.textContent = result.frames ? "应用并分组" : "应用布局";
        drawPlan(result);
        preview.hidden = false;
        hint.hidden = true;
        status.textContent = result.frames ? "将创建 " + result.frames.length + " 个分组 · 已有分组和固定节点保留" :
            label + " · 待移动 " + result.moves.length + " 项" + (result.nodes.some(n=>n.primary) ? " · 绿色为主线" : "");
        apply.onclick = () => {
            const current = compute();
            clearPreview();
            if (!samePlan(result, current)) {
                status.textContent = "画布已变化，请重新预览";
                return;
            }
            if (current.frames) {
                const Group = globalThis.LiteGraph?.LGraphGroup ?? globalThis.LGraphGroup ??
                    current.graph.groups?.[0]?.constructor;
                try {
                    change("已创建 " + current.frames.length + " 个分组", () => applyStages(current, Group));
                } catch (err) {
                    status.textContent = "分组失败 · " + err.message;
                }
                return;
            }
            change(label + " · 移动 " + current.moves.length + " 项", () => {
                for (const { item, dx, dy } of current.moves) item.move(dx || 0, dy || 0);
            });
        };
        if (document.activeElement === button) apply.scrollIntoView({ block: "nearest" });
    };
    smart.append(button);
}
const hint = document.createElement("p");
hint.textContent = "选范围看预览。按阶段分组会保留已有分组和固定节点。悬停色签可查看成员。主线优先和经典分列只调整位置。";
divider.before(preview, hint);
const tools = document.createElement("div");
tools.hidden = true;
tools.className = "tools";
tools.innerHTML = `<section>快速选择与排列<small>按上游位置排序</small></section>
<article><button>选择同类节点</button><button>选择预览与保存</button></article>
<button style="width:100%;margin-top:5px">将所选节点排成画廊</button>`;
const [similar, images, arrange] = tools.querySelectorAll("button");
function selectNodes(nodes) {
    if (!nodes.length) {
        status.textContent = "当前画布没有匹配节点";
        return;
    }
    app.canvas.selectItems(nodes);
    refresh();
    status.textContent = "已选择 " + nodes.length + " 个节点";
}
similar.onclick = () => {
    const types = new Set(selected().filter(n => !n.recomputeInsideNodes).map(n => n.type));
    if (!types.size) {
        status.textContent = "请先选中一个或多个示例节点";
        return;
    }
    selectNodes(app.canvas.graph.nodes.filter(n => types.has(n.type)));
};
images.onclick = () => selectNodes(app.canvas.graph.nodes.filter(n => ["PreviewImage", "SaveImage"].includes(n.type)));
arrange.onclick = () => {
    if (inputs.some(i => !i.reportValidity())) return;
    const nodes = selected().filter(n => !n.recomputeInsideNodes && !n.pinned && !n.flags.collapsed);
    if (nodes.length < 2) {
        status.textContent = "至少选择两个未固定且展开的节点";
        return;
    }
    const [x, y, columns] = inputs.map(i => i.valueAsNumber);
    change("画廊排列 " + nodes.length + " 项", () => gallery(nodes, [x, y], columns));
};

const lists = [];
function savedList(title, isSnapshot) {
    const box = document.createElement("div");
    box.innerHTML = `<section>${title}</section><select aria-label="${title}"></select>
        <article><button>${isSnapshot ? "恢复布局" : "载入参数"}</button><button>删除</button></article>
        <article class="save"><input aria-label="${title}名称" placeholder="输入名称" maxlength="48"><button>保存${isSnapshot ? "快照" : "预设"}</button></article>`;
    tools.append(box);
    const list = box.querySelector("select");
    const name = box.querySelector("input");
    const [load, remove, save] = box.querySelectorAll("button");
    const exportFile = document.createElement("button");
    let key;
    function storageKey() {
        return isSnapshot ? "yf.align.snapshots." + app.canvas.graph.id : "yf.align.presets";
    }
    box.addEventListener("click", event => {
        if (key === storageKey()) return;
        event.stopPropagation();
        reload();
        status.textContent = "已切换工作流，请重新选择快照";
    }, true);
    function read() {
        try {
            return readEntries(localStorage.getItem(key), isSnapshot);
        } catch {
            status.textContent = title + "读取失败，已保留原记录并暂停写入";
            return null;
        }
    }
    function reload(current = list.value) {
        const id = app.canvas.graph.id;
        key = storageKey();
        const records = isSnapshot && !id ? null : read();
        save.disabled = !records;
        const entries = records || [];
        list.replaceChildren(...entries.map(entry => new Option(entry.name, entry.name)));
        if (entries.some(entry => entry.name === current)) list.value = current;
        load.disabled = remove.disabled = !entries.length;
        exportFile.disabled = !entries.length;
        if (!entries.length) list.add(new Option("暂无" + title, ""));
        remove.textContent = "删除";
    }
    lists.push(reload);
    function write(entries, current) {
        const text = JSON.stringify(entries);
        try {
            readEntries(text, isSnapshot);
        } catch {
            status.textContent = "数据不完整，未覆盖原记录";
            return;
        }
        try {
            localStorage.setItem(key, text);
        } catch {
            status.textContent = "浏览器存储不可用或空间不足";
            return;
        }
        reload(current);
        name.value = "";
        status.textContent = current ? "已保存 · " + current : "已删除";
    }
    if (isSnapshot) {
        const transfer = document.createElement("article");
        transfer.className = "transfer";
        const importFile = document.createElement("button");
        const picker = document.createElement("input");
        picker.type = "file";
        picker.accept = ".json";
        picker.hidden = true;
        exportFile.textContent = "导出快照";
        importFile.textContent = "导入快照";
        transfer.append(exportFile, importFile, picker);
        box.append(transfer);
        exportFile.onclick = () => {
            const entry = read()?.find(e => e.name === list.value);
            if (!entry) return reload();
            const json = JSON.stringify({ format: "yf-layout-1", graphId: app.canvas.graph.id, ...entry });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
            link.download = entry.name.replace(/[<>:"/\\|?*]/g, "_") + ".yf.json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        };
        importFile.onclick = () => picker.click();
        picker.onchange = async () => {
            const file = picker.files[0];
            if (!file) return;
            picker.value = "";
            try {
                const text = await file.text();
                if (key !== storageKey()) return reload();
                const data = parseSnapshot(text, app.canvas.graph.id);
                const entries = read();
                if (!entries) return;
                const base = file.name.replace(/(?:\.yf)?\.json$/i, "") || "导入快照";
                let label = base;
                for (let i = 2; entries.some(e => e.name === label); i++) label = base + " (" + i + ")";
                write([...entries, { name: label, data }], label);
            } catch (error) {
                status.textContent = error instanceof SyntaxError ? "文件不是有效的 JSON" : error.message;
            }
        };
    }
    save.onclick = () => {
        const label = name.value.trim();
        const entries = read();
        if (!entries) return;
        if (!label || entries.some(e => e.name === label)) {
            status.textContent = label ? "名称已存在，请使用新名称" : "请先输入名称";
            name.focus();
            return;
        }
        if (!isSnapshot && inputs.some(i => !i.reportValidity())) return;
        const data = isSnapshot ? snapshot(app.canvas.graph) : inputs.map(i => i.valueAsNumber);
        write([...entries, { name: label, data }], label);
    };
    list.onchange = () => remove.textContent = "删除";
    remove.onclick = () => {
        if (remove.textContent === "删除") {
            remove.textContent = "确认删除";
            return;
        }
        const entries = read();
        if (entries) write(entries.filter(e => e.name !== list.value), "");
    };
    load.onclick = () => {
        const entry = read()?.find(e => e.name === list.value);
        if (!entry) return reload();
        remove.textContent = "删除";
        if (isSnapshot) {
            let skipped;
            change("恢复布局", () => skipped = restore(app.canvas.graph, entry.data));
            if (skipped) status.textContent = "已恢复，跳过固定或不匹配项 " + skipped + " 个";
        } else {
            inputs.forEach((input, i) => setRange(input, entry.data[i]));
            status.textContent = "已载入间距和列数 · " + entry.name;
        }
    };
}
savedList("布局快照", true);
savedList("排列预设", false);
panel.append(smart, tools, status);

function openPanel() {
    const bounds = app.canvas.canvas.getBoundingClientRect();
    anchor.value = "";
    switchTab(0);
    const items = selected();
    status.textContent = items[0]?.recomputeInsideNodes ? "按分组整体移动 · 跳过含固定项的组" : "拖动即时排版 · 调整列数后按网格调间距";
    panel.showPopover();
    panel.style.left = Math.max(0, Math.min(innerWidth, bounds.right) - panel.offsetWidth - 16) + "px";
    panel.style.top = Math.max(0, Math.min(bounds.top + 16, innerHeight - panel.offsetHeight)) + "px";
}

let refreshToolbar;
function runAction(action) {
    if (app.canvas.state.readOnly) return;
    if (!panel.matches(":popover-open")) anchor.value = "";
    refresh();
    const button = controls.get(action);
    if (!button.disabled) button.click();
}

function menu() {
    return [{ content: "YF 节点排版", callback: openPanel }];
}

app.registerExtension({
    name: "YF.Align",
    setup() {
        document.body.append(panel);
        refreshToolbar = installToolbar({
            canvas: app.canvas, panel, controls, inputs, setRange, selected, run: runAction,
            preview: previewAlignment, clear: clearGhost, open: openPanel,
            enabled: () => app.ui.settings.getSettingValue("YF.Align.Toolbar") !== false,
        });
        // Keep browser form undo from refocusing the last edited gap during canvas undo.
        app.canvas.canvas.addEventListener("keydown", event => {
            if ((event.ctrlKey || event.metaKey) && ["KeyZ", "KeyY"].includes(event.code)
                && (panel.matches(":popover-open") || document.getElementById("yf-quick")?.hidden === false)) event.preventDefault();
        }, true);
        installGuides(app.canvas, () => app.ui.settings.getSettingValue("YF.Align.Snap"));
    },
    settings: [{
        id: "YF.Align.Toolbar",
        name: "多选时显示 YF 快速排版工具栏",
        type: "boolean",
        defaultValue: true,
        onChange: () => refreshToolbar?.(),
    }, {
        id: "YF.Align.Snap",
        name: "拖动节点时显示辅助线并吸附（Alt 暂停）",
        type: "boolean",
        defaultValue: true,
    }],
    commands: [
        { id: command, label: "YF 节点排版", icon: "pi pi-th-large", function: openPanel },
        ...[...controls].map(([action, button]) => ({
            id: "YF.Align." + action,
            label: "YF 排版 · " + (button.getAttribute("aria-label") || button.textContent),
            function: () => {
                if (document.activeElement?.matches("input, textarea, select, [contenteditable=true]")) return;
                runAction(action);
            },
        })),
    ],
    getSelectionToolboxCommands() {
        refreshToolbar?.();
        return app.canvas.selectedItems.size ? [command] : [];
    },
    getNodeMenuItems: menu,
    getCanvasMenuItems: menu,
});
