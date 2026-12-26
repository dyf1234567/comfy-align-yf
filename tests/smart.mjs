import assert from "node:assert/strict";
import { plan } from "../web/smart.js";

function node(id, x, y, ...inputs) {
    return {
        id, x, y, inputs, flags: {},
        getInputLink(i) { return { origin_id: inputs[i], origin_slot: 0, target_slot: i }; },
        getConnectionPos(input, i) { return [x, y + (input ? 25 : 10) + i * 10]; },
        measure(r) { r.splice(0, 4, this.x, this.y, 80, 50); },
    };
}

const a = node(1, 100, 30), b = node(2, 0, 200, 1);
const c = node(3, 50, 130, 1), d = node(4, 300, 300, 2, 3);
const graph = { nodes: [a, b, c, d], groups: [] };
const moves = (mode, nodes, anchor) => plan(graph, nodes, mode, 20, 15, anchor).moves;
const all = moves("all", []);
assert.equal(all.find(v => v.item === a).dx, -100);
assert.equal(all.find(v => v.item === d).dx, -100);
assert.equal(all.find(v => v.item === b).dx, 100);
assert.equal(all.find(v => v.item === c).dx, 50);
assert(moves("up", [b]).every(n => [a, b].includes(n.item)));
assert(moves("down", [c]).every(n => [c, d].includes(n.item)));
assert.equal(moves("ports", [a, b], "2")[0].dy, 185);
assert.equal(moves("ports", [a, b], "1")[0].dy, -185);
assert(plan(graph, [a, d], "ports", 20, 15).error);
a.pinned = true;
assert(!moves("all", []).some(v => v.item === a));
a.inputs.push(4);
assert(moves("all", []).length);
assert.deepEqual(a.inputs, [4]);
a.inputs.pop();
b.x = 100;
b.y = 30;
assert.equal(moves("separate", [b])[0].dy, 165);
assert.equal(b.y, 30);

const root = node(10, 0, 0);
const top = node(11, 100, 0, 10), bottom = node(12, 100, 300, 10);
const endTop = node(13, 200, 300, 11), endBottom = node(14, 200, 0, 12);
top.measure = r => r.splice(0, 4, 100, 0, 80, 120);
const branches = [root, top, bottom, endTop, endBottom];
const parallel = plan({ nodes: branches }, branches, "parallel", 20, 15);
const finalY = item => {
    const n = parallel.nodes.find(n => n.item === item);
    return n.y + n.dy;
};
assert.equal(finalY(top), finalY(endTop));
assert.equal(finalY(bottom), finalY(endBottom));
assert.equal(finalY(bottom), 135);
const chain = plan({ nodes: branches }, branches, "chain", 20, 15, "12");
assert.deepEqual(chain.moves.map(n => n.item.id), [10, 14]);
assert.equal(chain.moves[0].dy, 315);
assert.equal(chain.moves[1].dy, 285);
assert.equal(bottom.y, 300);
const join = node(15, 300, 0, 14, 13);
const joined = [...branches, join];
const ordered = plan({ nodes: joined }, joined, "selected", 20, 15);
assert(ordered.nodes.find(n => n.item === endBottom).rank < ordered.nodes.find(n => n.item === endTop).rank);

const vae = node(16, 700, 100);
endTop.inputs.push(16);
endBottom.inputs.push(16);
for (const item of [top, bottom]) item.type = "Sampler";
for (const item of [endTop, endBottom]) item.type = "Decode";
root.type = "Model";
vae.type = "VAE";
join.type = "Join";
const repeated = { nodes: [...joined, vae], groups: [] };
const matched = plan(repeated, [], "similar", 20, 15);
assert.deepEqual(matched.nodes.map(n => n.item.id), [11, 13, 12, 14]);
const [a1, a2, b1, b2] = matched.nodes;
assert.equal(a1.y + a1.dy, a2.y + a2.dy);
assert.equal(b1.y + b1.dy, b2.y + b2.dy);
assert.equal(a2.x + a2.dx, b2.x + b2.dx);
assert.equal(b1.y + b1.dy - a1.y - a1.dy, 135);
endTop.pinned = true;
assert(plan(repeated, [], "similar", 20, 15).error);
endTop.pinned = false;
endTop.type = "Other";
assert(plan(repeated, [], "similar", 20, 15).error);
endTop.type = "Decode";
endTop.inputs.reverse();
assert(plan(repeated, [], "similar", 20, 15).error);
endTop.inputs.reverse();
const outputs = [node(17, 800, 10, 13), node(18, 900, 300, 14)];
outputs.forEach(n => n.type = "PreviewImage");
const example = { nodes: [root, vae, top, bottom, endTop, endBottom, ...outputs], groups: [] };
const rows = plan(example, [], "similar", 30, 20);
assert.deepEqual(rows.nodes.map(n => n.item.id), [11, 13, 17, 12, 14, 18]);
assert(!rows.moves.some(n => n.item === root || n.item === vae));
assert.equal(rows.nodes[2].x + rows.nodes[2].dx, rows.nodes[5].x + rows.nodes[5].dx);
assert.deepEqual(outputs.map(n => n.inputs), [[13], [14]]);
