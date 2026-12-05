import {Cluster} from "./raft.mjs";

export const scenarios = {
  conflito: {name: "Dois líderes, uma decisão", end: 190,
    summary: "Uma partição isola o líder com uma réplica. Os dois lados recebem escritas. Reconecte a rede e acompanhe a reconciliação."},
  queda: {name: "Queda e recuperação", end: 160,
    summary: "O líder desliga após confirmar uma escrita. A maioria elege um sucessor. Na volta, o servidor recupera as entradas que perdeu."},
  livre: {name: "Bancada livre", end: 0,
    summary: "Escolha uma réplica para desligá-la, isolar seu segmento ou propor uma escrita. Avance o relógio para observar o efeito."}
};

export function newRun(key, seed = 42) {
  return {key, seed, sim: new Cluster(seed), original: null, actions: []};
}

export function act(run, action) {
  const {sim} = run;
  switch (action.type) {
    case "power": sim.power(action.id); break;
    case "split": sim.isolate([action.id, (action.id + 1) % 5]); break;
    case "heal": sim.isolate([]); break;
    case "write": return sim.propose(action.id, action.command);
  }
  return true;
}

export function advance(run) {
  const {sim, key} = run;
  const leader = () => sim.nodes.filter(n => n.up && n.role === "líder").sort((a,b) => b.term-a.term)[0];
  sim.step();
  if (key === "livre") return;
  if (sim.tick === 50 && leader()) {
    run.original = leader().id;
    sim.propose(run.original, "reserva A");
  }
  if (run.original === null) return;
  if (sim.tick === 65) {
    if (key === "conflito") {
      sim.isolate([run.original, (run.original + 1) % 5]);
      sim.propose(run.original, "reserva B");
    } else sim.power(run.original);
  }
  if (sim.tick === 120 && leader()) sim.propose(leader().id, "reserva C");
  if (sim.tick === 140) {
    if (key === "conflito") sim.isolate([]);
    else sim.power(run.original);
  }
}
