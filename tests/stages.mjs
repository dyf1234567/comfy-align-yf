import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,samePlan} from '../web/smart.js';
import {applyStages} from '../web/stages.js';

function fixture(spec) {
    const nodes = spec.map(([type,...inputs],id)=>({
        type,id,inputs,flags:{},x:50*id,y:40*id,
        measure(r){r.splice(0,4,this.x,this.y,180,90)},
        getInputLink(i){return {origin_id:inputs[i],origin_slot:0,target_slot:i}},
        move(dx,dy){this.x+=dx;this.y+=dy}
    }));
    return {nodes,groups:[],add(g){this.groups.push(g);g.graph=this},remove(g){this.groups.splice(this.groups.indexOf(g),1)}};
}
class Group {
    constructor(title){this.title=title;this.flags={}}
    get boundingRect(){return [...this.pos,...this.size]}
    recomputeInsideNodes(){
        const [x,y,w,h]=this.boundingRect;
        this.children=new Set(this.graph.nodes.filter(n=>n.x>=x && n.x+180<=x+w && n.y>=y && n.y+90<=y+h));
    }
}
const sample = ()=>fixture([["CheckpointLoaderSimple"],["CLIPTextEncode",0],["KSampler",0,1],["VAEDecode",2,0],
    ["UpscaleModelLoader"],["ImageUpscaleWithModel",4,3],["VAEEncode",5,0],["KSampler",6,0,1],["VAEDecode",7,0],["SaveImage",8],["Note"]]);
const compute = (g,scope=[])=>plan(g,scope,scope.length?"selected":"all",80,40,"","stages");
const positions=g=>g.nodes.map(n=>[n.x,n.y]);
test("Tela RefMod groups image and audio preparation without notes",()=>{
    const g=fixture([["LoadImage"],["ResizeImageMaskNode",0],["LoadAudio"],["MieTelaCreateRefMod",1,2],["MarkdownNote"]]);
    const p=compute(g);
    assert.deepEqual(p.frames.map(f=>f.title),["参考制作"]);
    assert.deepEqual(p.nodes.map(n=>n.item.id),[0,1,2,3]);
});
test("stage classification, preview safety, actual frame membership and repeat",()=>{
    const g=sample(), before=positions(g), p=compute(g);
    assert.deepEqual(positions(g),before);
    assert.deepEqual(p.frames.map(f=>f.title),["共用输入","生图","放大","二次采样","输出"]);
    assert.deepEqual(p.frames.map(f=>f.members.map(n=>n.item.id).sort()),[[0,1],[2,3],[4,5,6],[7,8],[9]]);
    assert(samePlan(p,compute(g)));
    applyStages(p,Group);
    g.groups.forEach((group,i)=>assert.deepEqual(group.children,new Set(p.frames[i].members.map(n=>n.item))));
    assert(compute(g).error);
    assert.deepEqual(positions(g)[10],before[10]);
});
test("Tela resize before generation and upscale after generation",()=>{
    const g=fixture([["LoadImage"],["ResizeImageMaskNode",0],["MieTelaRef2VASamplerV2",1],
        ["MiniMaxH3LatentUpscaleWithModel",2],["MieTelaFL2VASamplerV2",3],["CreateVideo",4],["SaveVideo",5]]);
    assert.deepEqual(compute(g).frames.map(f=>f.title),["视频生成","放大","二次采样","后期处理","输出"]);
});
test("selection excludes unrelated items and preserves pinned nodes and manual groups",()=>{
    const g=sample(), before=positions(g);
    const old=new Group('manual'); old.pos=[-10,-10];old.size=[195,110];g.add(old);
    g.nodes[4].pinned=true;
    const p=compute(g,g.nodes.slice(0,6));
    assert.deepEqual(p.nodes.map(n=>n.item.id),[1,2,3,5]);
    applyStages(p,Group);
    assert.equal(g.groups[0],old);
    for(const i of [0,4,6,7,8,9,10]) {
        assert.deepEqual(positions(g)[i],before[i]);
        for(const gr of g.groups.slice(1))assert(!gr.children.has(g.nodes[i]));
    }
});
test("reject changed stage and roll back partial group creation",()=>{
    const g=sample(), before=positions(g), p=compute(g);
    g.nodes[2].type="FaceDetailer";
    assert(!samePlan(p,compute(g)));
    g.nodes[2].type="KSampler";
    g.add=function(gr){gr.graph=this;this.groups.push(gr);if(this.groups.length===2)throw Error("failed")};
    assert.throws(()=>applyStages(p,Group),/failed/);
    assert.deepEqual(positions(g),before);
    assert.equal(g.groups.length,0);
});
test("independent pipelines get distinct frames, other layout styles remain available",()=>{
    const g=fixture([["KSampler"],["SaveImage",0],["KSampler"],["SaveImage",2]]);
    assert.deepEqual(compute(g).frames.map(f=>f.title),["生图","输出","生图 2","输出 2"]);
    for(const style of ["flow","classic"]) {
        const p=plan(g,[],"all",80,40,"",style);
        assert(!p.frames);
        assert.equal(p.nodes.some(n=>n.primary),style==="flow");
    }
});
test("selected second pass uses full upstream context without moving upstream nodes",()=>{
    const g=sample();
    const before=positions(g);
    const p=compute(g,g.nodes.slice(7,10));
    assert.deepEqual(p.frames.map(f=>f.title),["二次采样","输出"]);
    applyStages(p,Group);
    assert.deepEqual(positions(g).slice(0,7),before.slice(0,7));
});
