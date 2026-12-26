import { layout } from "./layout.js";

export function parseSnapshot(text, graphId) {
    const file = JSON.parse(text);
    if (file?.format !== "yf-layout-1" || !file.data) throw new Error("无法识别快照格式");
    if (file.graphId !== graphId) throw new Error("工作流编号不同，请打开原工作流后导入");
    return validateLayout(file.data);
}

function validateLayout({ nodes, groups, reroutes }) {
    const vector = (v, size) => Array.isArray(v) && v.length === size &&
        v.every((n, i) => Number.isFinite(n) && Math.abs(n) < 1e9 && (i < 2 || n >= 0));
    const valid = (items, check) => Array.isArray(items) && items.every(e => e &&
        (Number.isSafeInteger(e.id) || typeof e.id === "string") && check(e)) &&
        new Set(items.map(e => e.id)).size === items.length;
    if (!valid(nodes, n => typeof n.type === "string" && typeof n.collapsed === "boolean" &&
        vector(n.pos, 2) && vector(n.size, 2) && n.size.every(v => v > 0)) ||
        !valid(groups, g => vector(g.bounds, 4)) || !valid(reroutes, r => vector(r.pos, 2))) {
        throw new Error("快照数据无效");
    }
    return {
        nodes: nodes.map(({ id, type, pos, size, collapsed }) => ({ id, type, pos, size, collapsed })),
        groups: groups.map(({ id, bounds }) => ({ id, bounds })),
        reroutes: reroutes.map(({ id, pos }) => ({ id, pos })),
    };
}

export function readEntries(text, isSnapshot) {
    if (text === null) return [];
    const entries = JSON.parse(text);
    if (!Array.isArray(entries)) throw new Error("记录格式无效");
    return entries.map(({ name, data }) => {
        if (typeof name !== "string" || !name) throw new Error("名称无效");
        if (isSnapshot) return { name, data: validateLayout(data) };
        if (!Array.isArray(data) || data.length !== 3 ||
            !data.every(Number.isSafeInteger) || data[0] < 0 || data[1] < 0 || data[2] < 1) {
            throw new Error("排列参数无效");
        }
        return { name, data };
    });
}

export function snapshot(graph) {
    return {
        nodes: graph.nodes.map(n => ({
            id: n.id, type: n.type, pos: [...n.pos], size: [...n.size], collapsed: !!n.flags.collapsed,
        })),
        groups: graph.groups.map(g => ({ id: g.id, bounds: [...g.boundingRect] })),
        reroutes: [...graph.reroutes.values()].map(r => ({ id: r.id, pos: [...r.pos] })),
    };
}

export function restore(graph, saved) {
    const nodes = new Map(graph.nodes.map(n => [n.id, n]));
    const groups = new Map(graph.groups.map(g => [g.id, g]));
    let skipped = 0;
    for (const entry of saved.nodes) {
        const node = nodes.get(entry.id);
        if (!node || node.type !== entry.type || node.pinned) {
            skipped++;
            continue;
        }
        if (!!node.flags.collapsed !== entry.collapsed) node.collapse(true);
        if (!node.flags.yfSizeLocked && node.resizable !== false &&
            (entry.size[0] !== node.size[0] || entry.size[1] !== node.size[1])) node.setSize([...entry.size]);
        node.move(entry.pos[0] - node.pos[0], entry.pos[1] - node.pos[1]);
    }
    for (const entry of saved.groups) {
        const group = groups.get(entry.id);
        if (group && !group.pinned) group.setBounds(...entry.bounds);
        else skipped++;
    }
    for (const entry of saved.reroutes) {
        const point = graph.reroutes.get(entry.id);
        if (point && !point.pinned) point.move(entry.pos[0] - point.pos[0], entry.pos[1] - point.pos[1]);
        else skipped++;
    }
    return skipped;
}

export function gallery(nodes, gaps, columns) {
    const targets = nodes.filter(n => !n.pinned && !n.flags.collapsed);
    if (targets.length < 2) return;
    const width = Math.max(...targets.map(n => n.size[0]));
    for (const node of targets) {
        if (!node.flags.yfSizeLocked && node.resizable !== false && node.size[0] !== width) node.setSize([width, node.size[1]]);
    }
    targets.sort((a, b) => {
        const left = a.inputs?.length && a.getInputLink(0);
        const right = b.inputs?.length && b.getInputLink(0);
        const first = left && a.graph.getNodeById(left.origin_id);
        const second = right && b.graph.getNodeById(right.origin_id);
        return (first || a).pos[1] - (second || b).pos[1] || a.pos[0] - b.pos[0];
    });
    layout(targets, "gallery", gaps, columns);
}
