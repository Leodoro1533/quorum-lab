import {label} from "./raft.mjs";
import {newRun, scenarios, act, advance} from "./scenarios.mjs";

const $ = id => document.getElementById(id);
const position = [[260,45],[420,120],[355,245],[165,245],[100,120]];
const svg = (tag, attrs, text) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  if (text) el.textContent = text;
  return el;
};
let run, timer, horizon, history;
const selected = () => Number($("node").value);
for (const [key, info] of Object.entries(scenarios)) $("scenario").add(new Option(info.name,key));
for (let i=0;i<5;i++) $("node").add(new Option(label(i),i));

function drawMap(s) {
  const map = $("map");
  map.replaceChildren();
  for (const n of s.nodes) for (const b of s.nodes.slice(n.id+1)) {
    const [x1,y1] = position[n.id], [x2,y2] = position[b.id];
    const live = n.up && b.up && s.linked(n.id,b.id);
    map.append(svg("line",{x1,y1,x2,y2,stroke:live?"#45646a":"#8d604d","stroke-dasharray":live?"0":"4 8"}));
  }
  for (const p of s.queue) {
    const [a,b] = position[p.from], [c,d] = position[p.to];
    const f = (s.tick-p.sent+0.5)/(p.due-p.sent+0.5);
    const dot=svg("circle",{cx:a+(c-a)*f,cy:b+(d-b)*f,r:3.5,fill:p.type.startsWith("vot")?"#f5bd75":"#a2edc9"});
    dot.append(svg("title",{},p.type+" · "+label(p.from)+" → "+label(p.to)));
    map.append(dot);
  }
  for (const n of s.nodes) {
    const [x,y]=position[n.id];
    const color = !n.up?"#677279":n.role==="líder"?"#9cebc6":n.role==="candidato"?"#f4b772":"#b0c5ca";
    const group=svg("g",{transform:"translate("+x+" "+y+")",style:"cursor:pointer"});
    if (selected()===n.id) group.append(svg("circle",{r:31,fill:"none",stroke:color,"stroke-dasharray":"3 4"}));
    group.append(svg("circle",{r:24,fill:"#14242a",stroke:color,"stroke-width":2}),
      svg("text",{"text-anchor":"middle",y:5,fill:color,"font-family":"monospace","font-size":15},label(n.id)),
      svg("text",{"text-anchor":"middle",y:44,fill:color,"font-size":12},n.up?n.role:"offline"));
    group.onclick=()=>{$("node").value=n.id;render()};
    map.append(group);
  }
}

function render() {
  const s=run.sim, n=s.nodes[selected()], free=run.key==="livre";
  $("time").textContent=s.tick;
  $("seek").max=Math.max(1,horizon); $("seek").value=s.tick;
  $("network").textContent=new Set(s.groups).size===1?"REDE UNIFICADA":"REDE PARTICIONADA";
  $("role").textContent=label(n.id)+" / "+(n.up?n.role:"offline");
  $("term").textContent=n.term; $("commit").textContent=n.commit; $("length").textContent=n.log.length-1;
  $("manual").hidden=!free; $("help").textContent=free?"Cada intervenção fica registrada no replay.":"A bancada livre permite intervir neste cluster manualmente.";
  $("power").textContent=n.up?"Desligar":"Religar";
  $("propose").querySelector("button").disabled=!n.up || n.role!=="líder";
  $("summary").textContent=scenarios[run.key].summary;
  $("matrix").replaceChildren();
  for (const node of s.nodes) {
    const row=document.createElement("div"); row.className="logline";
    const name=document.createElement("b"); name.textContent=label(node.id); row.append(name);
    node.log.slice(1).forEach((entry,i)=>{
      const cell=document.createElement("button");
      const info=label(node.id)+" · #"+(i+1)+" · mandato "+entry.term+" · "+entry.command;
      cell.className="cell "+(i<node.commit?"confirmed":"pending");
      cell.textContent=entry.term; cell.title=info; cell.setAttribute("aria-label",info);
      cell.onclick=()=>{$("entry").textContent=info}; row.append(cell);
    });
    $("matrix").append(row);
  }
  $("events").replaceChildren();
  for (const e of s.events.slice(-32).reverse()) {
    const li=document.createElement("li"), t=document.createElement("time");
    t.textContent="t"+e.tick; li.append(t,document.createTextNode(e.detail)); $("events").append(li);
  }
  drawMap(s);
}

function stop(){clearInterval(timer);timer=null;$("play").textContent="▶ Executar"}
function step() {
  if (run.key!=="livre" && run.sim.tick>=scenarios[run.key].end) {stop();return}
  advance(run);
  for (const item of history.filter(x=>x.tick===run.sim.tick)) act(run,item.action);
  horizon=Math.max(horizon,run.sim.tick);
}
function seek(t) {
  stop();
  run=newRun(run.key);
  for (const item of history.filter(x=>x.tick===0)) act(run,item.action);
  while(run.sim.tick<t) step();
  $("entry").textContent="";
  render();
}
function reset(preview=false){
  stop(); run=newRun($("scenario").value); history=[];
  horizon=scenarios[run.key].end;
  seek(preview?56:0);
  const leader=run.sim.nodes.find(n=>n.role==="líder");
  $("node").value=leader?.id??0; render();
}
function manual(action) {
  stop();
  if (act(run,action)) {
    history=history.filter(x=>x.tick<=run.sim.tick);
    history.push({tick:run.sim.tick,action}); horizon=run.sim.tick;
  }
  render();
}
$("play").onclick=()=>{
  if(timer){stop();return}
  if(run.key!=="livre" && run.sim.tick===horizon) seek(0);
  $("play").textContent="Ⅱ Pausar";
  timer=setInterval(()=>{step();render()},140);
};
$("step").onclick=()=>{stop();step();render()};
$("restart").onclick=()=>reset();
$("seek").oninput=e=>seek(Math.min(horizon,Number(e.target.value)));
$("node").onchange=render; $("scenario").onchange=()=>reset();
$("power").onclick=()=>manual({type:"power",id:selected()});
$("split").onclick=()=>manual({type:"split",id:selected()});
$("heal").onclick=()=>manual({type:"heal"});
$("propose").onsubmit=e=>{e.preventDefault();const cmd=$("cmd").value.trim();if(cmd)manual({type:"write",id:selected(),command:cmd});$("cmd").value=""};
$("export").onclick=()=>{
  const report={scenario:run.key,seed:run.seed,tick:run.sim.tick,actions:history.filter(x=>x.tick<=run.sim.tick),events:run.sim.events,
    replicas:run.sim.nodes.map(({id,term,up,commit,log})=>({id,term,up,commit,log}))};
  const href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
  const a=document.createElement("a"); a.href=href;a.download="quorum-"+run.key+"-"+run.sim.tick+".json";a.click();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
};
reset(true);
