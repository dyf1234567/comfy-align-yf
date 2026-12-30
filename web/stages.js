import { measureGroups } from "./layout.js";

const phases = {
    reference:["参考制作","#5367a3"],
    shared:["共用输入","#547793"], generate:["生图","#287a72"], video:["视频生成","#287a72"],
    upscale:["放大","#936532"], refine:["二次采样","#7657a6"], detail:["局部修复","#a15172"],
    post:["后期处理","#5065a1"], output:["输出","#427944"]
};

function phase(type, prior) {
    const t = type.replace(/[\s_-]/g,"").toLowerCase();
    if (/^mietelacreaterefmod(v\d+)?$/.test(t)) return "reference";
    if (/^(save|previewimage|previewvideo|vhsvideocombine)|保存图|预览图|保存视频/.test(t)) return "output";
    if (/loader|loadmodel|^load|settings|provider|selector|samplerselect|guider|scheduler|addlora|加载器/.test(t)) return;
    if (/detailer|facefix|facerestore|修脸|修手|局部修复/.test(t)) return "detail";
    if (/upscal|superresolution|seedvr2|relayvsr|放大|超分/.test(t)) return "upscale";
    if (/ksampler|samplercustom|sampleradvanced|samplerv?\d*$|文生图|图生图|采样器/.test(t)) {
        return prior ? "refine" : /tela|video|视频/.test(t) ? "video" : "generate";
    }
    if (/createvideo|videocombine|interpolat|frameinterp|rife|colorcorrect|sharpen|插帧|调色|合成视频/.test(t)) return "post";
    if (prior && /imagescal|latentresize|imageresize|resizeimage/.test(t)) return "upscale";
    return prior;
}

function classify(layers) {
    // Follow the media path first. A shared model is not evidence of a second pass.
    for (const layer of layers) for (const n of layer) {
        const prior = n.incoming.filter(e => !/^(INT|FLOAT|STRING|BOOLEAN|MODEL|VAE|CLIP|CONDITIONING|CONTROL_NET)$/i.test(e.link.type))
            .map(e => e.from).filter(m => m.stage && m.stage !== "output").sort((a,b)=>b.depth-a.depth)[0];
        n.stage = phase(n.item.type || "", prior?.stage);
    }
    // Assign remaining helpers to their consumers without duplicating shared inputs.
    for (const layer of [...layers].reverse()) for (const n of layer) {
        if (n.stage) continue;
        const targets = new Set(n.outgoing.map(e => e.to.stage).filter(Boolean));
        n.stage = targets.size > 1 ? "shared" : targets.values().next().value;
    }
}

function pipelines(nodes) {
    const left = new Set(nodes), result = [];
    while (left.size) {
        const part = new Set([left.values().next().value]);
        for (const n of part) {
            left.delete(n);
            for (const m of [...n.prev, ...n.next]) if (left.has(m)) part.add(m);
        }
        result.push([...part]);
    }
    return result.sort((a,b) => Math.min(...a.map(n=>n.y)) - Math.min(...b.map(n=>n.y)));
}

function pack(members, x, top, obstacles, gapX, gapY, place) {
    const cols = [];
    for (const n of members.sort((a,b)=>a.depth-b.depth || a.rank-b.rank)) {
        const parents = n.incoming.filter(e=>e.from.stage===n.stage);
        n.localDepth = Math.max(0,...parents.map(e=>e.from.localDepth+1));
        (cols[n.localDepth] ??= []).push(n);
    }
    const pad = 30, header = 48;
    const widths = cols.map(col => Math.max(...col.map(n=>n.w)));
    const heights = cols.map(col => col.reduce((sum,n)=>sum+n.h,0)+gapY*(col.length-1));
    const w = Math.max(220, widths.reduce((a,b)=>a+b,0)+gapX*(cols.length-1)+2*pad);
    const h = Math.max(120, Math.max(...heights)+2*pad+header);
    const box = {x,y:top,w,h};
    place(box,x,top,obstacles,Math.max(32,gapY));
    const y = top+box.dy;
    let cx = x+pad;
    cols.forEach((col,i) => {
        let cy = y+header+pad+(h-header-2*pad-heights[i])/2;
        for (const n of col) {
            n.dx = cx-n.x;
            n.dy = cy-n.y;
            cy += n.h+gapY;
        }
        cx += widths[i]+gapX;
    });
    return {x,y,w,h,members};
}

export function stagePlan(graph, scope, units, edges, gapX, gapY, columns, place) {
    const free = [...scope].filter(n => !n.item.group && !n.item.pinned);
    if (!free.length) return {error:"请选未分组的可移动节点，或整理整张画布"};
    // Keep upstream context when only the second pass is selected.
    classify(columns(units,edges));
    for (const n of free) n.depth = 0;
    columns(new Set(free),edges);
    const nodes = free.filter(n=>n.stage);
    if (!nodes.length) return {error:"未识别到处理阶段，请扩大选区或切换主线优先"};
    const assigned = new Set(nodes);
    const obstacles = [...units].filter(n=>!assigned.has(n)).sort((a,b)=>a.y-b.y);
    const left = Math.min(...nodes.map(n=>n.x));
    let top = Math.min(...nodes.map(n=>n.y));
    const frames = [], counts = new Map();
    for (const part of pipelines(nodes)) {
        const buckets = new Map();
        for (const n of part) {
            if (!buckets.has(n.stage)) buckets.set(n.stage, []);
            buckets.get(n.stage).push(n);
        }
        const pending = new Set(Object.keys(phases).filter(s=>buckets.has(s)));
        let x = left, bottom = top;
        while (pending.size) {
            const key = [...pending].find(s=>buckets.get(s).every(n=>
                n.incoming.every(e=>e.from.stage===s || !pending.has(e.from.stage)))) || pending.values().next().value;
            pending.delete(key);
            const f = pack(buckets.get(key),x,top,obstacles,gapX,gapY,place);
            const count = (counts.get(key)||0)+1;
            counts.set(key,count);
            const [title,color] = phases[key];
            f.title = title+(count>1 ? " "+count : "");
            f.color = color;
            for (const n of f.members) n.frame = f;
            frames.push(f);
            x += f.w+Math.max(60,gapX);
            bottom = Math.max(bottom,f.y+f.h);
        }
        top = bottom+Math.max(60,gapY);
    }
    return {graph,frames,nodes,moves:nodes.filter(n=>n.dx||n.dy),
        edges:edges.filter(e=>assigned.has(e.from)&&assigned.has(e.to))};
}

export function applyStages({graph,frames,moves}, Group) {
    if (typeof Group !== "function") throw Error("当前前端不支持原生分组");
    const groups = frames.map(f=>{
        const g = new Group(f.title);
        g.color = f.color;
        g.pos = [f.x,f.y];
        g.size = [f.w,f.h];
        return g;
    });
    const moved = [];
    try {
        for (const n of moves) {
            n.item.move(n.dx,n.dy);
            moved.push(n);
        }
        for (const g of groups) {
            graph.add(g);
            if (!graph.groups.includes(g)) throw Error("无法创建分组");
        }
        measureGroups(groups);
    } catch (err) {
        for (const g of groups.reverse()) if (graph.groups.includes(g)) graph.remove(g);
        for (const n of moved.reverse()) n.item.move(-n.dx,-n.dy);
        throw err;
    }
}
