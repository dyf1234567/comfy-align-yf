import assert from "node:assert/strict";
import test from "node:test";
import { groupItems, layout } from "../web/layout.js";
import { plan, samePlan } from "../web/smart.js";
import { readEntries } from "../web/tools.js";

function node(id, x, y, inputs = []) {
    return {
        id, inputs, flags: {}, type: "test", rect: [x, y, 50 + id % 57, 60 + id % 29],
        measure(r) { r.splice(0, 4, ...this.rect); },
        getInputLink(slot) { return { origin_id: inputs[slot], origin_slot: 0, target_slot: slot }; },
        move(dx, dy) { this.rect[0] += dx; this.rect[1] += dy; },
    };
}

test("group preview keeps native order, rejects changed members and moves nested nodes once", () => {
    const graph = { groups: [], nodes: [] };
    function group(id, x, children) {
        const g = {
            id, graph, flags: {}, boundingRect: [x, 10, 200, 160], children: new Set(children),
            recomputeInsideNodes() { graph.groups.reverse(); },
            move(dx, dy, skip) {
                assert.equal(skip, true);
                this.boundingRect[0] += dx;
                this.boundingRect[1] += dy;
            },
        };
        graph.groups.push(g);
        return g;
    }
    const n = node(1, 350, 60);
    const inner = group(2, 330, [n]);
    const parent = group(3, 300, [inner, n]);
    const left = group(4, 0, []);
    const original = [...graph.groups];
    const compute = () => plan(graph, [], "all", 20, 30);
    const first = compute();
    assert.deepEqual(graph.groups, original);
    assert(samePlan(first, compute()));
    parent.children.add(node(7, 360, 55));
    assert(!samePlan(first, compute()));
    layout(groupItems(graph.groups), "gapX", [10, 20], 1);
    assert.deepEqual([left.boundingRect[0], parent.boundingRect[0], inner.boundingRect[0], n.rect[0]], [0, 210, 240, 260]);
});

test("invalid saved entries are rejected before use", () => {
    assert.deepEqual(readEntries(null, true), []);
    for (const invalid of ["", "{}", "[null]", '[{"name":"x","data":[10,20,0]}]']) {
        assert.throws(() => readEntries(invalid, false));
    }
    assert.throws(() => readEntries('[{"name":"x","data":{}}]', true));
    assert.deepEqual(readEntries('[{"name":"a","data":[0,0,1]}]', false)[0].data, [0,0,1]);
});

test("preview rejects changes to stationary nodes and graph edges", () => {
    const nodes = [node(1, 0, 0), node(2, 120, 50, [1])];
    const compute = () => plan({nodes, groups: []}, [], "all", 80, 40);
    const before = compute();
    nodes[0].rect[3]++;
    assert(!samePlan(before, compute()));
    nodes[0].rect[3]--;
    nodes[1].inputs.length = 0;
    assert(!samePlan(before, compute()));
});

test("mixed cycles, fan-out and pinned obstacles remain stable across repeated previews", () => {
    const nodes = Array.from({length: 240}, (_, i) => node(i, i * 43 % 650, i * 11 % 350,
        i % 5 === 0 ? [(i + 1) % 240] : [i - 1, Math.floor(i / 5)]));
    for (const n of nodes) n.pinned = n.id % 23 === 0;
    for (const style of ["classic", "flow"]) for (const mode of ["all", "parallel", "separate", "up", "down"]) {
        const compute = () => plan({nodes, groups: []}, mode === "up" ? [nodes[239]] :
            mode === "down" ? [nodes[0]] : nodes, mode, 60, 20, "", style);
        const result = compute();
        assert(samePlan(result, compute()));
        assert(result.moves.length > 0);
        for (const n of result.moves) {
            assert(!n.item.pinned);
            assert(Number.isFinite(n.dx) && Number.isFinite(n.dy));
            for (const other of nodes) {
                if (n.item === other) continue;
                const m = result.nodes.find(v => v.item === other);
                const [x, y, w, h] = other.rect;
                const dx = x + (m?.dx || 0) - n.x - n.dx;
                const dy = y + (m?.dy || 0) - n.y - n.dy;
                assert(dx >= n.w || dy >= n.h || dx <= -w || dy <= -h, mode);
            }
        }
    }
});

import { liveLayout } from "../web/layout.js";
test("slider reflow matches a single layout from the initial selection", () => {
    for (const action of ["gapX", "gapY", "grid"]) {
        const make = () => Array.from({length: 18}, (_, i) =>
            Object.assign(node(i, (i*71)%300, (i*83)%220), {pinned: i===4}));
        const real = make(), expected = make();
        const move = liveLayout(real, action);
        for (const n of [1, 7, 2, 15, 3]) move([n*11, n*19], n);
        layout(expected, action, [33,57], 3);
        assert.deepEqual(real.map(n=>n.rect), expected.map(n=>n.rect));
    }
});

test("flow keeps late inputs near consumers and aligns actual main ports", () => {
    const nodes = [node(1, 0, 0), node(2, 130, 20, [1]), node(3, 270, 65, [2]),
        node(4, 5, 180), node(5, 500, 200, [3, 4])];
    for (const n of nodes) n.getConnectionPos = input => [0, n.rect[1] + (input ? 10 : 22)];
    const graph = {nodes, groups: []};
    const original = nodes.map(n => [...n.rect]);
    const compute = anchor => plan(graph, [], "all", 35, 20, anchor, "flow");
    const p = compute("");
    const [a,b,c,d,e] = p.nodes;
    const x = n => n.x + n.dx, y = n => n.y + n.dy;
    assert.deepEqual(p.nodes.filter(n => n.primary).map(n => n.item.id), [1,2,3,5]);
    assert.equal(x(c), x(d));
    assert.equal(y(b), y(a) + 12);
    assert.equal(y(e), y(c) + 12);
    assert(Math.abs(y(d)-y(c)) >= Math.min(c.h,d.h)+20);
    assert(samePlan(p, compute("")));
    assert.deepEqual(nodes.map(n=>n.rect), original);
    const anchored = plan(graph, nodes, "selected", 35, 20, "4", "flow");
    assert(anchored.nodes[3].primary);
    assert(!anchored.nodes[2].primary);
    assert(!plan(graph, [], "all", 35, 20, "", "classic").nodes.some(n=>n.primary));
});

