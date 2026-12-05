import test from "node:test";
import assert from "node:assert/strict";
import {Cluster} from "./raft.mjs";
import {advance,newRun} from "./scenarios.mjs";
import {auditSeed} from "./audit.mjs";
const until=(run,t)=>{while(run.sim.tick<t) advance(run)};

test("a minoria recebe a proposta B mas não a confirma; após o reparo só A e C sobrevivem",()=>{
  const run=newRun("conflito");
  until(run,130);
  const old=run.sim.nodes[run.original];
  assert.equal(old.log.at(-1).command,"reserva B");
  assert.equal(old.log[old.commit].command,"reserva A");
  assert.equal(run.sim.nodes.filter(n=>n.role==="líder").length,2);
  until(run,190);
  for(const n of run.sim.nodes){
    assert.deepEqual(n.log.filter(e=>e.command.startsWith("reserva")).map(e=>e.command),["reserva A","reserva C"]);
    assert.equal(n.commit,n.log.length-1);
  }
});

test("reinício conserva o histórico confirmado e recupera a escrita perdida durante a queda",()=>{
  const run=newRun("queda");
  until(run,130);
  const old=run.sim.nodes[run.original];
  assert.equal(old.up,false);
  assert.equal(old.log.at(-1).command,"reserva A");
  until(run,160);
  assert.equal(old.up,true);
  assert.equal(old.log[old.commit].command,"reserva C");
});

test("um candidato com log atrasado recebe voto negativo mesmo em mandato maior",()=>{
  const s=new Cluster(), n=s.nodes[0];
  const deadline=n.deadline;
  n.log.push({term:2,command:"pedido confirmado"});
  s.receive(n,{type:"voto",from:1,term:3,last:5,lastTerm:1});
  assert.equal(n.vote,null);
  assert.equal(n.deadline,deadline);
  assert.equal(s.queue.at(-1).ok,false);
});

test("uma resposta atrasada de mandato anterior não confirma entradas",()=>{
  const r=newRun("livre");until(r,55);
  const leader=r.sim.nodes.find(n=>n.role==="líder");
  const before=leader.commit;
  r.sim.propose(leader.id,"pedido novo");
  for(const peer of r.sim.nodes.filter(n=>n!==leader)){
    r.sim.receive(leader,{type:"recibo",from:peer.id,term:leader.term-1,ok:true,end:before+1});
  }
  assert.equal(leader.commit,before);
});

test("relógio, transporte e eventos podem ser reproduzidos exatamente",()=>{
  const a=newRun("conflito"), b=newRun("conflito");
  until(a,150);until(b,150);assert.deepEqual(a,b);
});

test("falhas combinadas respeitam segurança e convergem após recuperação",()=>{
  for(let seed=1;seed<=16;seed++) auditSeed(seed);
});
