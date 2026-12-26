function resize(nodes, action) {
    const targets = nodes.filter(n => !n.flags.collapsed && !n.flags.yfSizeLocked && n.resizable !== false);
    if (!targets.length) return;
    const sizes = targets.map(n => n.size);
    const width = Math.max(...sizes.map(s => s[0]));
    const height = Math.max(...sizes.map(s => s[1]));
    for (const n of targets) {
        n.setSize([action === "height" ? n.size[0] : width,
                   action === "width" ? n.size[1] : height]);
    }
}

function grid(items, columns, gaps, start, keepOrder) {
    const rows = [];
    const widths = Array(columns).fill(0);
    if (!keepOrder) items.sort((a, b) => a.rect[1] - b.rect[1] || a.rect[0] - b.rect[0]);
    for (let i = 0; i < items.length; i += columns) {
        const row = items.slice(i, i + columns);
        if (!keepOrder) row.sort((a, b) => a.rect[0] - b.rect[0]);
        row.forEach(({ rect }, j) => widths[j] = Math.max(widths[j], rect[2]));
        rows.push(row);
    }
    let y = start[1];
    for (const row of rows) {
        let x = start[0];
        row.forEach(({ node, rect }, j) => {
            node.move(x - rect[0], y - rect[1]);
            x += widths[j] + gaps[0];
        });
        y += Math.max(...row.map(item => item.rect[3])) + gaps[1];
    }
}

export function measureGroups(groups) {
    if (!groups.length) return;
    // LiteGraph sorts the live group list while collecting nested members.
    const live = groups[0].graph.groups;
    const order = [...live];
    try {
        const visited = new Set();
        for (const group of [...groups]) group.recomputeInsideNodes(100, visited);
    } finally {
        order.forEach((group, i) => {
            if (live[i] !== group) live[i] = group;
        });
    }
}

export function groupItems(groups) {
    measureGroups(groups);
    const claimed = new Set();
    const roots = groups.filter(g => !groups.some(parent => parent !== g && parent.children.has(g)));
    const items = [];
    for (const group of roots) {
        const children = [...group.children];
        if (children.some(child => claimed.has(child))) return null;
        for (const child of children) claimed.add(child);
        items.push({
            id: group.id,
            group, children,
            pinned: group.pinned || children.some(child => child.pinned),
            flags: group.flags,
            measure(rect) { rect.splice(0, 4, ...group.boundingRect); },
            move(dx, dy) {
                group.move(dx, dy, true);
                for (const child of children) child.move(dx, dy, true);
            },
        });
    }
    return items;
}

export function layout(nodes, action, gaps, columns, anchorId = "", preview) {
    const anchored = anchorId !== "" && /^(start|center|end)/.test(action);
    const movable = nodes.filter(n => !n.pinned || (anchored && String(n.id) === anchorId));
    if (movable.length < 2) return;
    if (["width", "height", "size"].includes(action)) return resize(movable, action);
    const items = movable.map(node => {
        const rect = [0, 0, 0, 0];
        if (node.flags.collapsed) node.getBounding(rect);
        else node.measure(rect);
        return { node, rect };
    });
    const start = [0, 1].map(i => Math.min(...items.map(({ rect }) => rect[i])));
    if (action === "grid" || action === "gallery") {
        return grid(items, Math.min(columns, items.length), gaps, start, action === "gallery");
    }

    const axis = action.endsWith("Y") ? 1 : 0;
    const op = action.slice(0, -1);
    const end = Math.max(...items.map(({ rect }) => rect[axis] + rect[axis + 2]));
    const anchor = anchored && items.find(item => String(item.node.id) === anchorId);
    if (anchor) start[axis] = anchor.rect[axis];
    const span = anchor ? anchor.rect[axis + 2] : end - start[axis];
    const factor = { start: 0, center: 0.5, end: 1 }[op];
    let cursor = start[axis];
    let gap = gaps[axis];
    if (factor === undefined) {
        items.sort((a, b) => a.rect[axis] - b.rect[axis] || a.rect[1-axis] - b.rect[1-axis]);
        if (op === "even") {
            const total = items.reduce((sum, { rect }) => sum + rect[axis + 2], 0);
            gap = Math.max(0, (span - total) / (items.length - 1));
        }
    }
    for (const { node, rect } of items) {
        if (node.pinned || node === anchor?.node) continue;
        const length = rect[axis + 2];
        const offset = [0, 0];
        if (factor !== undefined) {
            offset[axis] = start[axis] + (span - length) * factor - rect[axis];
        } else {
            offset[axis] = cursor - rect[axis];
            if (op === "line") offset[1-axis] = start[1-axis] - rect[1-axis];
            cursor += length + gap;
        }
        if (preview) preview(rect, offset);
        else node.move(...offset);
    }
}

// Calculate every frame from the original bounds so grid reflow never changes sort order.
export function liveLayout(nodes, action) {
    const proxies = nodes.filter(n => !n.pinned).map(node => {
        const initial = [0, 0, 0, 0];
        if (node.flags.collapsed) node.getBounding(initial);
        else node.measure(initial);
        let x = 0, y = 0;
        return {
            flags: {},
            measure(rect) { rect.splice(0, 4, ...initial); },
            move(dx, dy) {
                if (dx !== x || dy !== y) node.move(dx - x, dy - y);
                x = dx;
                y = dy;
            },
        };
    });
    return (gaps, columns) => layout(proxies, action, gaps, columns);
}
