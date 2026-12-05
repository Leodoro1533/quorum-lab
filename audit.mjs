import assert from "node:assert/strict";
import {Cluster} from "./raft.mjs";

// Observador externo ao protocolo. Mantém memória entre quedas de réplicas.
export function auditSeed(seed, ticks=400) {
  const sim = new Cluster(seed);
  const leaders = new Map(), committed = new Map();
  let rng = seed ^ 0xa5a5a5a5, observations = 0;
  const pick = n => {
    rng = (Math.imul(rng, 1103515245) + 12345) >>> 0;
    return Math.floor(rng / 4294967296 * n);
  };
  function inspect() {
    for (const node of sim.nodes) {
      if (node.up && node.role === "líder") {
        assert.equal(leaders.get(node.term) ?? node.id, node.id, "dois líderes no mesmo mandato");
        leaders.set(node.term,node.id);
      }
      for (let i=1;i<=node.commit;i++) {
        const signature = JSON.stringify(node.log[i]);
        assert.equal(committed.get(i) ?? signature,signature,"divergência entre entradas confirmadas");
        committed.set(i,signature);
      }
      observations++;
    }
  }
  for (let t=0;t<ticks;t++) {
    if (t%17 === 0) {
      const id=pick(5);
      switch(pick(4)) {
        case 0: sim.power(id); break;
        case 1: sim.isolate([id,(id+1)%5]); break;
        case 2: sim.isolate([]); break;
        case 3: break;
      }
    }
    if(t%9===0) for(const n of sim.nodes) sim.propose(n.id,"escrita-"+t+"-"+n.id);
    sim.step(); inspect();
  }
  sim.isolate([]);
  for (const n of sim.nodes) if(!n.up) sim.power(n.id);
  for(let t=0;t<200;t++) {sim.step();inspect()}
  const reference=sim.nodes[0];
  assert.equal(sim.nodes.filter(n=>n.role==="líder").length,1);
  for(const n of sim.nodes) {
    assert.deepEqual(n.log,reference.log,"logs não convergiram");
    assert.equal(n.commit,n.log.length-1,"entrada pendente após recuperação");
    for(const [i,signature] of committed) assert.equal(JSON.stringify(n.log[i]),signature);
  }
  return observations;
}
