import assert from "node:assert/strict";
import { gallery, snapshot, restore, parseSnapshot } from "../web/tools.js";
import { layout } from "../web/layout.js";
import { nearest } from "../web/guides.js";

const graph = {
    nodes: [], groups: [], reroutes: new Map(),
    getNodeById(id) { return this.nodes.find(n => n.id === id); },
};
function preview(id, x, y, source) {
    return {
        graph, id, type: "PreviewImage", inputs: [source], flags: {}, pos: [x, y], size: [100 + id, 70],
        getInputLink() { return { origin_id: this.inputs[0] }; },
        move(dx, dy) { this.pos[0] += dx; this.pos[1] += dy; },
        setSize(size) { this.size = size; },
        measure(r) { r.splice(0, 4, ...this.pos, ...this.size); },
        collapse() { this.flags.collapsed = !this.flags.collapsed; },
    };
}
const a = preview(1, 0, 10, 4), b = preview(2, 300, 10, 5), c = preview(3, 150, 150, 6);
const sources = [preview(4, 0, 200), preview(5, 0, 100), preview(6, 0, 0)];
graph.nodes = [a, b, c, ...sources];
const group = { id: 1, boundingRect: [0, 0, 500, 500], setBounds(...r) { this.boundingRect = r; } };
graph.groups.push(group);
const point = { id: 8, pos: [30, 40], move: a.move };
graph.reroutes.set(point.id, point);
const saved = snapshot(graph);
const file = { format: "yf-layout-1", graphId: "test", data: saved };
assert.deepEqual(parseSnapshot(JSON.stringify(file), "test"), saved);
assert.throws(() => parseSnapshot(JSON.stringify(file), "other"));
assert.throws(() => parseSnapshot("{", "test"));
const bad = structuredClone(file);
bad.data.nodes[0].pos[0] = null;
assert.throws(() => parseSnapshot(JSON.stringify(bad), "test"));
const offsets = [];
layout([a, b], "startX", [0, 0], 1, "", (_, offset) => offsets.push(offset));
assert.deepEqual(offsets, [[0, 0], [-300, 0]]);
assert.deepEqual(b.pos, [300, 10]);
const distances = [];
nearest([50, 0, 30, 30], [[0, 0, 20, 20], [95, 0, 40, 40]], 0, 6, distances);
assert.deepEqual(distances, [[20, 50], [80, 95]]);
gallery([a, b, c], [20, 10], 2);
assert.deepEqual([c.pos, b.pos, a.pos], [[0, 10], [123, 10], [0, 90]]);
assert.equal(a.size[0], 103);
a.inputs[0] = 6;
a.widgets_values = ["changed"];
b.flags.yfSizeLocked = true;
c.pinned = true;
a.collapse();
point.pos[1] = 100;
group.boundingRect[2] = 600;
assert.equal(restore(graph, saved), 1);
assert.deepEqual(a.pos, [0, 10]);
assert.deepEqual(a.size, [101, 70]);
assert.equal(a.flags.collapsed, false);
assert.deepEqual(a.inputs, [6]);
assert.deepEqual(a.widgets_values, ["changed"]);
assert.equal(b.size[0], 103);
assert.deepEqual(c.pos, [0, 10]);
assert.deepEqual(point.pos, [30, 40]);
assert.equal(group.boundingRect[2], 500);
