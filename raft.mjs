// Relógio virtual único para a simulação. Cada réplica decide usando somente
// o seu próprio estado e as mensagens RPC que recebe.
export class Cluster {
  constructor(seed = 42) {
    this.randomState = seed >>> 0;
    this.tick = 0;
    this.packetId = 0;
    this.queue = [];
    this.events = [];
    this.groups = [0, 0, 0, 0, 0];
    this.nodes = this.groups.map((_, id) => ({
      id, term: 0, vote: null, log: [{term: 0, command: "início"}], commit: 0,
      up: true, role: "seguidor", deadline: this.timeout(), votes: new Set()
    }));
  }

  random(max) {
    this.randomState = (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0;
    return Math.floor(this.randomState / 4294967296 * max);
  }

  timeout() { return this.tick + 16 + this.random(18); }
  record(kind, detail) { this.events.push({tick: this.tick, kind, detail}); }
  linked(a, b) { return this.groups[a] === this.groups[b]; }
  send(node, to, type, payload = {}) {
    if (!this.linked(node.id, to) || !this.nodes[to].up) return;
    this.queue.push({id: ++this.packetId, from: node.id, to, type, term: node.term,
      sent: this.tick, due: this.tick + 1 + this.random(3), ...payload});
  }

  step() {
    this.tick++;
    const ready = this.queue.filter(p => p.due <= this.tick);
    this.queue = this.queue.filter(p => p.due > this.tick);
    for (const p of ready) {
      if (this.nodes[p.to].up && this.linked(p.from, p.to)) this.receive(this.nodes[p.to], p);
    }
    for (const n of this.nodes) {
      if (!n.up || n.deadline > this.tick) continue;
      if (n.role === "líder") this.broadcast(n);
      else this.elect(n);
    }
  }

  elect(n) {
    n.role = "candidato";
    n.term++;
    n.vote = n.id;
    n.votes = new Set([n.id]);
    n.deadline = this.timeout();
    this.record("eleição", label(n.id) + " solicita votos no mandato " + n.term);
    for (const other of this.nodes) if (other.id !== n.id) {
      this.send(n, other.id, "voto", {last: n.log.length - 1, lastTerm: n.log.at(-1).term});
    }
  }

  broadcast(n) {
    n.deadline = this.tick + 5;
    for (const other of this.nodes) if (other.id !== n.id) this.append(n, other.id);
  }

  append(n, to) {
    const prev = n.next[to] - 1;
    this.send(n, to, "replicar", {prev, prevTerm: n.log[prev].term,
      entries: n.log.slice(prev + 1), commit: n.commit});
  }

  receive(n, p) {
    if (p.term > n.term) {
      n.term = p.term;
      n.vote = null;
      n.role = "seguidor";
      // Só votos concedidos e contato com líder renovam o prazo do seguidor.
    }
    if (p.type === "voto") {
      const lastTerm = n.log.at(-1).term;
      const fresh = p.lastTerm > lastTerm || (p.lastTerm === lastTerm && p.last >= n.log.length - 1);
      const ok = p.term === n.term && fresh && (n.vote === null || n.vote === p.from);
      if (ok) { n.vote = p.from; n.deadline = this.timeout(); }
      this.send(n, p.from, "votou", {ok});
    }
    if (p.type === "votou" && p.term === n.term && n.role === "candidato" && p.ok) {
      n.votes.add(p.from);
      if (n.votes.size >= 3) {
        n.role = "líder";
        n.next = this.nodes.map(() => n.log.length);
        n.match = this.nodes.map(() => 0);
        this.record("liderança", label(n.id) + " assume o mandato " + n.term);
        n.log.push({term: n.term, command: "início de mandato"});
        this.broadcast(n);
      }
    }
    if (p.type === "replicar") this.onAppend(n, p);
    if (p.type === "recibo" && n.role === "líder" && p.term === n.term) {
      if (!p.ok) {
        if (p.prev === n.next[p.from] - 1) {
          n.next[p.from] = Math.max(n.match[p.from] + 1, 1, p.prev);
          this.append(n, p.from);
        }
        return;
      }
      n.match[p.from] = Math.max(n.match[p.from], p.end);
      n.next[p.from] = n.match[p.from] + 1;
      const replicated = n.match.map((v, id) => id === n.id ? n.log.length - 1 : v);
      const quorumIndex = replicated.sort((a, b) => b - a)[2];
      if (quorumIndex > n.commit && n.log[quorumIndex].term === n.term) {
        n.commit = quorumIndex;
        this.record("commit", label(n.id) + " confirma até #" + quorumIndex + " · " + n.log[quorumIndex].command);
      }
    }
  }

  onAppend(n, p) {
    const current = p.term === n.term;
    if (current) { n.role = "seguidor"; n.deadline = this.timeout(); }
    const ok = current && n.log[p.prev]?.term === p.prevTerm;
    const end = p.prev + p.entries.length;
    if (ok) {
      for (const [offset, entry] of p.entries.entries()) {
        const index = p.prev + 1 + offset;
        if (n.log[index]?.term === entry.term) continue;
        if (index <= n.commit) throw Error("Tentativa de sobrescrever entrada confirmada");
        if (index < n.log.length) this.record("reparo", label(n.id) + " substitui sufixo a partir de #" + index);
        n.log.splice(index, Infinity, ...p.entries.slice(offset));
        break;
      }
      n.commit = Math.max(n.commit, Math.min(p.commit, end));
    }
    this.send(n, p.from, "recibo", {ok, end, prev: p.prev});
  }

  propose(id, command) {
    const n = this.nodes[id];
    if (!n.up || n.role !== "líder") return false;
    n.log.push({term: n.term, command});
    this.record("proposta", label(id) + " recebe «" + command + "»");
    this.broadcast(n);
    return true;
  }

  isolate(ids) {
    this.groups = this.nodes.map(n => Number(ids.includes(n.id)));
    this.queue = this.queue.filter(p => this.linked(p.from, p.to));
    this.record("rede", ids.length ? "Partição · " + ids.map(label).join(" + ") : "Conectividade restaurada");
  }

  power(id) {
    const n = this.nodes[id];
    n.up = !n.up;
    n.role = "seguidor";
    n.deadline = this.timeout();
    n.commit = 0;
    this.queue = this.queue.filter(p => p.to !== id && p.from !== id);
    this.record("energia", label(id) + (n.up ? " reiniciou" : " desligou"));
  }
}

export const label = id => "N" + (id + 1);
