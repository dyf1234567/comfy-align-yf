import { stagePlan } from "./stages.js";
import { groupItems } from "./layout.js";

export function samePlan(previous, current) {
    if (current.error || current.nodes.length !== previous.nodes.length ||
        current.edges.length !== previous.edges.length) return false;
    if (previous.graph !== current.graph || previous.frames?.length !== current.frames?.length) return false;
    if (previous.frames?.some((f,i) =>
        ["title","color","x","y","w","h"].some(k=>f[k] !== current.frames[i][k]))) return false;
    const identity = n => n.item.group || n.item;
    return current.nodes.every((node, i) => {
        const old = previous.nodes[i];
        if (identity(node) !== identity(old) || node.frame?.title !== old.frame?.title ||
            ["x", "y", "w", "h", "dx", "dy"].some(k => node[k] !== old[k])) return false;
        if (!node.item.group) return true;
        const children = node.item.children;
        return children.length === old.item.children.length && children.every((n, j) => n === old.item.children[j]);
    }) && current.edges.every((edge, i) => {
        const old = previous.edges[i];
        return edge.source === old.source && edge.target === old.target &&
            edge.link.origin_slot === old.link.origin_slot && edge.link.target_slot === old.link.target_slot;
    });
}

function block(item) {
    const rect = [];
    if (item.flags.collapsed) item.getBounding(rect);
    else item.measure(rect);
    const [x, y, w, h] = rect;
    return { item, x, y, w, h, prev: new Set(), next: new Set(), depth: 0 };
}

function connected(seeds, side) {
    const result = new Set(seeds);
    for (const node of result) {
        for (const neighbor of node[side]) result.add(neighbor);
    }
    return result;
}

function columns(nodes, edges) {
    const pending = new Map();
    const ready = [];
    for (const node of nodes) {
        const degree = [...node.prev].filter(p => nodes.has(p)).length;
        pending.set(node, degree);
        if (!degree) ready.push(node);
    }
    const layers = [];
    while (pending.size) {
        // Break a cycle for layout only, keeping every workflow link intact.
        if (!ready.length) {
            let first;
            for (const n of pending.keys()) if (!first || n.x < first.x) first = n;
            ready.push(first);
        }
        const node = ready.pop();
        pending.delete(node);
        (layers[node.depth] ??= []).push(node);
        for (const next of node.next) {
            if (!pending.has(next)) continue;
            next.depth = Math.max(next.depth, node.depth + 1);
            pending.set(next, pending.get(next) - 1);
            if (!pending.get(next)) ready.push(next);
        }
    }
    for (const layer of layers) {
        layer.sort((a, b) => a.y - b.y || a.x - b.x);
        layer.forEach((node, i) => node.rank = i);
    }
    for (const node of nodes) {
        node.incoming = [];
        node.outgoing = [];
    }
    for (const edge of edges) {
        if (!nodes.has(edge.from) || !nodes.has(edge.to) || edge.from.depth >= edge.to.depth) continue;
        edge.to.incoming.push(edge);
        edge.from.outgoing.push(edge);
    }
    for (const side of ["prev", "next", "prev"]) {
        for (const layer of side === "prev" ? layers : [...layers].reverse()) {
            for (const node of layer) {
                const incoming = side === "prev";
                const links = incoming ? node.incoming : node.outgoing;
                let sum = 0;
                for (const { from, to, link } of links) {
                    const slot = incoming ? link.origin_slot : link.target_slot;
                    sum += (incoming ? from : to).rank + 0.45 * slot / (slot + 1);
                }
                node.order = links.length ? sum / links.length : node.rank;
            }
            layer.sort((a, b) => a.order - b.order);
            layer.forEach((node, i) => node.rank = i);
        }
    }
    return layers;
}

// Longest forward path through the chosen anchor, ignoring back edges of cycles.
function mainChain(nodes, edges, anchor) {
    const layers = columns(nodes, edges);
    for (const layer of layers) {
        for (const node of layer) {
            node.length = 0;
            for (const edge of node.incoming) {
                if (edge.from.length + 1 > node.length) {
                    node.length = edge.from.length + 1;
                    node.before = edge;
                }
            }
        }
    }
    for (const layer of layers.reverse()) {
        for (const node of layer) {
            node.tail = 0;
            for (const edge of node.outgoing) {
                if (edge.to.tail + 1 > node.tail) {
                    node.tail = edge.to.tail + 1;
                    node.after = edge;
                }
            }
        }
    }
    const root = anchor || [...nodes].reduce((a, b) => a.length >= b.length ? a : b);
    const path = [];
    for (let edge = root.before; edge; edge = edge.from.before) path.push(edge);
    for (let edge = root.after; edge; edge = edge.to.after) path.push(edge);
    return path;
}

function place(node, x, y, obstacles, gap) {
    for (const other of obstacles) {
        if (other.y >= y + node.h) break;
        if (x < other.x + other.w && x + node.w > other.x &&
            y < other.y + other.h && y + node.h > other.y) {
            y = other.y + other.h + gap;
        }
    }
    node.dx = x - node.x;
    node.dy = y - node.y;
    return y + node.h + gap;
}

function straighten(edges, nodes, anchor) {
    const visited = new Set([...nodes].filter(n => n.item.pinned || n === anchor));
    const queue = [...visited];
    const links = new Map([...nodes].map(n => [n, []]));
    for (const { from, to, source, target, link } of edges) {
        if (!nodes.has(from) || !nodes.has(to)) continue;
        const delta = source.getConnectionPos(false, link.origin_slot)[1] -
            target.getConnectionPos(true, link.target_slot)[1];
        links.get(from).push([to, delta]);
        links.get(to).push([from, -delta]);
    }
    let cursor = 0;
    for (const root of [null, ...[...nodes].sort((a, b) => a.x - b.x)]) {
        if (root && !visited.has(root)) {
            visited.add(root);
            queue.push(root);
        }
        while (cursor < queue.length) {
            const current = queue[cursor++];
            for (const [next, delta] of links.get(current)) {
                if (visited.has(next)) continue;
                next.dy = (current.dy || 0) + delta;
                visited.add(next);
                queue.push(next);
            }
        }
    }
}

function matchingRows(nodes, edges) {
    const next = new Map(), previous = new Set();
    const uniqueInputs = new Map();
    for (const node of nodes) {
        const inputs = [...node.prev].filter(p => nodes.has(p) && p.next.size === 1);
        if (inputs.length === 1) uniqueInputs.set(node, inputs[0]);
    }
    for (const edge of edges) {
        const { from, to } = edge;
        if (uniqueInputs.get(to) !== from) continue;
        if (!from.item.type || !to.item.type || from.item.pinned || to.item.pinned) continue;
        if (!next.has(from)) next.set(from, { to, ports: [] });
        next.get(from).ports.push([edge.link.origin_slot, edge.link.target_slot]);
        previous.add(to);
    }
    const families = new Map();
    for (const root of next.keys()) {
        if (previous.has(root)) continue;
        const row = [], signature = [];
        for (let n = root; n; n = next.get(n)?.to) {
            row.push(n);
            signature.push([n.item.type, next.get(n)?.ports]);
        }
        const key = JSON.stringify(signature);
        if (!families.has(key)) families.set(key, []);
        families.get(key).push(row);
    }
    return [...families.values()].filter(rows => rows.length > 1);
}

function arrangeRows(families, units, gapX, gapY) {
    const matched = new Set(families.flat(2));
    const obstacles = [...units].filter(n => !matched.has(n)).sort((a, b) => a.y - b.y);
    for (const rows of families) {
        rows.sort((a, b) => a[0].y - b[0].y || a[0].x - b[0].x);
        const widths = rows[0].map((_, i) => Math.max(...rows.map(row => row[i].w)));
        const left = Math.min(...rows.map(row => row[0].x));
        let y = Math.min(...rows.flat().map(n => n.y));
        for (const row of rows) {
            const h = Math.max(...row.map(n => n.h));
            const bounds = { h, w: widths.reduce((a, b) => a + b) + gapX * (widths.length - 1), x: left, y };
            const bottom = place(bounds, left, y, obstacles, gapY);
            let x = left;
            row.forEach((node, i) => {
                node.dx = x - node.x;
                node.dy = y + bounds.dy - node.y;
                x += widths[i] + gapX;
            });
            y = bottom;
        }
        obstacles.push(...rows.flat().map(n => ({ x: n.x + n.dx, y: n.y + n.dy, w: n.w, h: n.h })));
        obstacles.sort((a, b) => a.y - b.y);
    }
    return matched;
}

function nearConsumers(layers) {
    const result = layers.map(() => []);
    for (const layer of [...layers].reverse()) {
        for (const n of layer) {
            if (n.outgoing.length) n.depth = Math.min(...n.outgoing.map(e => e.to.depth)) - 1;
            result[n.depth].push(n);
        }
    }
    return result;
}

function portY(n, item, input, slot) {
    const y = item.getConnectionPos?.(input, slot)?.[1] - n.y;
    return Number.isFinite(y) ? Math.max(0, Math.min(n.h, y)) : n.h / 2;
}

// Place the main path first, then expand into the closest available space
// above or below each connected port. Coordinates stay local until apply.
function flowLayout(nodes, edges, obstacles, gapX, gapY, anchor) {
    const layers = nearConsumers(columns(nodes, edges));
    const movable = [...nodes].filter(n => !n.item.pinned);
    let x = Math.min(...movable.map(n => n.x));
    const top = Math.min(...movable.map(n => n.y));
    for (const layer of layers) {
        for (const n of layer) {
            n.dx = n.item.pinned ? 0 : x - n.x;
            n.score = 0;
            n.links = [];
            for (const e of n.incoming) {
                const delta = portY(e.from, e.source, false, e.link.origin_slot) -
                    portY(n, e.target, true, e.link.target_slot);
                e.from.links.push([n, delta]);
                n.links.push([e.from, -delta]);
                const weight = /^(IMAGE|VIDEO|LATENT|MODEL)$/i.test(e.link.type) ? 3 : 1;
                const score = e.from.score + weight;
                if (score > n.score) {
                    n.score = score;
                    n.parent = e.from;
                    n.parentDelta = delta;
                }
            }
            if (n === anchor) n.score += nodes.size * 4;
        }
        if (layer.length) x += Math.max(...layer.map(n => n.w)) + gapX;
    }
    const placed = new Set();
    const occupied = new Map();
    for (const layer of layers) {
        const taken = [];
        for (const n of layer) occupied.set(n, taken);
    }
    function put(n, desired) {
        placed.add(n);
        if (n.item.pinned) return;
        const taken = occupied.get(n);
        const ranges = taken.map(m => [m.y + m.dy - n.h - gapY, m.y + m.dy + m.h + gapY]);
        ranges.sort((a, b) => a[0] - b[0]);
        let above = desired, below = desired;
        for (const [lo, hi] of ranges) if (lo < below && below < hi) below = hi;
        for (const [lo, hi] of ranges.reverse()) if (lo < above && above < hi) above = lo;
        n.dy = (desired - above < below - desired ? above : below) - n.y;
        taken.push(n);
    }
    for (const end of [...nodes].sort((a,b) => b.score - a.score || a.y - b.y)) {
        if (placed.has(end)) continue;
        const path = [];
        for (let n = end; n && !placed.has(n); n = n.parent) path.push(n);
        const queue = path.reverse();
        for (const n of queue) {
            n.primary = queue.length > 1;
            n.queued = true;
        }
        for (const n of queue) {
            const targets = n.links.filter(([m]) => placed.has(m))
                .map(([m, delta]) => m.y + (m.dy || 0) - delta).sort((a,b) => a-b);
            const main = n.primary && n.parent;
            put(n, main ? main.y + (main.dy || 0) + n.parentDelta :
                targets.length ? targets[Math.floor(targets.length / 2)] : top);
            for (const [m] of n.links) {
                if (!m.queued) {
                    m.queued = true;
                    queue.push(m);
                }
            }
        }
    }
    const shift = top - Math.min(...movable.map(n => n.y + n.dy));
    for (const layer of layers) {
        let cursor = top;
        for (const n of layer.filter(n => !n.item.pinned).sort((a,b) => a.y+a.dy-b.y-b.dy)) {
            cursor = place(n, n.x + n.dx, Math.max(cursor, n.y + n.dy + shift), obstacles, gapY);
        }
    }
}

export function plan(graph, selected, mode, gapX, gapY, anchorId, style = "classic") {
    const whole = mode === "all" || (mode === "similar" && !selected.length);
    const scope = ["all","selected","up","down"].includes(mode);
    const stages = style === "stages" && scope;
    const grouped = stages || whole || selected.some(n => n.recomputeInsideNodes);
    const groups = grouped ? groupItems([...(graph.groups || [])]) : [];
    if (!groups) return { error: "分组存在共用成员，请先分开或仅选节点" };
    const owners = new Map();
    for (const group of groups) {
        const unit = block(group);
        owners.set(group.group, unit);
        for (const child of group.children) owners.set(child, unit);
    }
    const byId = new Map();
    for (const node of graph.nodes) {
        if (!owners.has(node)) owners.set(node, block(node));
        byId.set(node.id, node);
    }
    const units = new Set(owners.values());
    const edges = [];
    for (const target of graph.nodes) {
        for (let i = 0; i < target.inputs?.length; i++) {
            const link = target.getInputLink(i);
            if (!link) continue;
            const source = byId.get(link.origin_id);
            const from = owners.get(source), to = owners.get(target);
            if (!from || from === to) continue;
            from.next.add(to);
            to.prev.add(from);
            edges.push({ from, to, source, target, link });
        }
    }
    const seeds = new Set(selected.map(n => owners.get(n)).filter(Boolean));
    let nodes = whole ? units : seeds;
    if (mode === "up" || mode === "down") {
        nodes = connected(seeds, mode === "up" ? "prev" : "next");
    }
    if (stages) return stagePlan(graph, nodes, units, edges, gapX, gapY, columns, place);
    if (nodes.size < 2 && mode !== "separate") return { error: "范围内不足两个节点或分组" };
    const movable = [...nodes].filter(n => !n.item.pinned);
    if (!movable.length) return { error: "没有可移动的节点或分组" };
    if (mode === "similar") {
        const families = matchingRows(nodes, edges);
        if (!families.length) return { error: "未找到两条类型及端口一致的连续分支" };
        nodes = arrangeRows(families, units, gapX, gapY);
    } else if (mode === "ports" || mode === "chain") {
        const anchor = owners.get(selected.find(n => String(n.id) === anchorId));
        const links = mode === "chain" ? mainChain(nodes, edges, anchor) : edges;
        if (!links.some(e => nodes.has(e.from) && nodes.has(e.to))) return { error: "请选择直接相连的节点" };
        const start = mode === "chain" ? links.find(e => e.from.depth === 0)?.from : null;
        straighten(links, nodes, anchor || start);
    } else {
        const obstacles = [...units].filter(n => n.item.pinned || !nodes.has(n)).sort((a, b) => a.y - b.y);
        if (style === "flow" && scope && edges.some(e=>nodes.has(e.from)&&nodes.has(e.to))) {
            flowLayout(nodes,edges,obstacles,gapX,gapY,owners.get(selected.find(n=>String(n.id)===anchorId)));
        } else if (mode === "separate") {
            for (const n of movable.sort((a, b) => a.y - b.y)) {
                place(n, n.x, n.y, obstacles, gapY);
                const y = n.y + n.dy;
                let lo = 0, hi = obstacles.length;
                while (lo < hi) {
                    const mid = (lo + hi) >>> 1;
                    if (obstacles[mid].y <= y) lo = mid + 1;
                    else hi = mid;
                }
                obstacles.splice(lo, 0, { x: n.x, y, w: n.w, h: n.h });
            }
        } else {
            let x = Math.min(...movable.map(n => n.x));
            const top = Math.min(...movable.map(n => n.y));
            const layers = columns(nodes, edges);
            const heights = [];
            if (mode === "parallel") {
                for (const layer of layers) {
                    for (const n of layer) heights[n.rank] = Math.max(heights[n.rank] || 0, n.h);
                }
            }
            for (const layer of layers) {
                let y = top;
                for (const n of layer) {
                    if (n.item.pinned) {
                        if (heights.length) y += heights[n.rank] + gapY;
                        continue;
                    }
                    y = place(n, x, y, obstacles, gapY);
                    if (heights.length) y += heights[n.rank] - n.h;
                }
                x += Math.max(...layer.map(n => n.w)) + gapX;
            }
        }
    }
    const moves = movable.filter(n => n.dx || n.dy);
    return { moves, nodes: [...nodes], edges: edges.filter(e => nodes.has(e.from) && nodes.has(e.to)) };
}
