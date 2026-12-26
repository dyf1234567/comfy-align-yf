function bounds(node) {
    if (node.flags.collapsed) return node.getBounding();
    const rect = [0, 0, 0, 0];
    node.measure(rect);
    return rect;
}

export function nearest(box, others, axis, limit, distances) {
    const cross = 1 - axis;
    const start = box[axis], length = box[axis + 2], end = start + length;
    const top = box[cross], bottom = top + box[cross + 2];
    let best, left, right;
    for (const rect of others) {
        const a = rect[axis], b = a + rect[axis + 2];
        const c = rect[cross], d = c + rect[cross + 2];
        for (let fraction = 0; fraction <= 1; fraction += 0.5) {
            const target = a + fraction * (b - a);
            const delta = target - (start + fraction * length);
            if (Math.abs(delta) > limit || (best && Math.abs(delta) >= Math.abs(best.delta))) continue;
            best = { delta, target, from: Math.min(top, c), to: Math.max(bottom, d) };
        }
        if (c >= bottom || d <= top) continue;
        if (b <= start && (left == null || b > left)) left = b;
        if (a >= end && (right == null || a < right)) right = a;
    }
    if (distances) {
        if (left != null) distances.push([left, start]);
        if (right != null) distances.push([end, right]);
    }
    if (left != null && right != null) {
        const gap = (right - left - length) / 2;
        const delta = left + gap - start;
        if (Math.abs(delta) <= limit && (!best || Math.abs(delta) <= Math.abs(best.delta))) {
            return { delta, gap, left, right, center: (top + bottom) / 2 };
        }
    }
    return best;
}

function draw(ctx, guide, axis, distances, center, delta) {
    const point = (x, y) => axis ? [y, x] : [x, y];
    ctx.beginPath();
    if (guide && guide.gap == null) {
        ctx.moveTo(...point(guide.target, guide.from));
        ctx.lineTo(...point(guide.target, guide.to));
    }
    const tick = 5 / ctx.getTransform().a;
    for (let [x, end] of distances) {
        if (end <= center.axis) end += delta;
        else x += delta;
        if (end <= x) continue;
        ctx.moveTo(...point(x, center.cross));
        ctx.lineTo(...point(end, center.cross));
        for (const edge of [x, end]) {
            ctx.moveTo(...point(edge, center.cross - tick));
            ctx.lineTo(...point(edge, center.cross + tick));
        }
        const label = String(Math.round((end - x) * 10) / 10);
        ctx.fillText(label, ...point((x + end) / 2, center.cross - tick));
    }
    ctx.stroke();
}

export function installGuides(canvas, enabled) {
    const layer = document.createElement("canvas");
    layer.style.cssText = "position:fixed;pointer-events:none;z-index:1000";
    const ctx = layer.getContext("2d");
    let nodes, others, correction;

    function update(event) {
        const { scale, offset } = canvas.ds;
        const boxes = nodes.map(bounds);
        const box = [0, 1].map(i => Math.min(...boxes.map(b => b[i])) - correction[i]);
        for (const i of [0, 1]) {
            box.push(Math.max(...boxes.map(b => b[i] + b[i+2])) - correction[i] - box[i]);
        }
        ctx.resetTransform();
        ctx.clearRect(0, 0, layer.width, layer.height);
        ctx.scale(scale, scale);
        ctx.translate(offset[0], offset[1]);
        ctx.strokeStyle = ctx.fillStyle = "#ff579d";
        ctx.lineWidth = 1.5 / scale;
        ctx.font = "bold " + 13 / scale + "px system-ui";
        ctx.textAlign = "center";
        const next = [0, 0];
        if (!event.altKey && !event.shiftKey) {
            const distances = [[], []];
            const guides = [0, 1].map(i => nearest(box, others, i, 6 / scale, distances[i]));
            for (const i of [0, 1]) next[i] = guides[i]?.delta ?? 0;
            for (const i of [0, 1]) {
                draw(ctx, guides[i], i, distances[i], {
                    axis: box[i], cross: box[1-i] + next[1-i] + box[3-i] / 2,
                }, next[i]);
            }
        }
        const dx = next[0] - correction[0], dy = next[1] - correction[1];
        if (dx || dy) {
            for (const node of nodes) node.move(dx, dy);
            canvas.setDirty(true, true);
        }
        correction = next;
    }

    function stop() {
        window.removeEventListener("pointermove", update);
        window.removeEventListener("blur", stop);
        window.removeEventListener("pointercancel", stop);
        layer.remove();
        nodes = others = null;
    }
    canvas.canvas.addEventListener("litegraph:dragging-items-changed", ({ detail }) => {
        if (!detail.dragging) return stop();
        if (!enabled() || canvas.state.readOnly || canvas.state.ghostNodeId != null) return;
        const selected = canvas.selectedItems;
        if (!selected.size || [...selected].some(n => n.pinned || typeof n.measure !== "function")) return;
        nodes = [...selected];
        others = canvas.graph.nodes.filter(n => !selected.has(n)).map(bounds);
        correction = [0, 0];
        const rect = canvas.canvas.getBoundingClientRect();
        layer.width = rect.width;
        layer.height = rect.height;
        layer.style.left = rect.left + "px";
        layer.style.top = rect.top + "px";
        document.body.append(layer);
        window.addEventListener("pointermove", update);
        window.addEventListener("blur", stop);
        window.addEventListener("pointercancel", stop);
    });
}
