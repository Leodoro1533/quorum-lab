# Quórum Lab

Laboratório interativo de consenso distribuído em cinco réplicas. Uma reserva aparece no log do líder. A rede se divide antes de a maioria confirmar. Quando as réplicas voltam a conversar, qual reserva sobrevive?

**Projeto de [Rockstar](https://github.com/Leodoro1533).**

[Abrir a demonstração interativa](https://leodoro1533.github.io/quorum-lab/)

![Duas lideranças em mandatos diferentes durante uma partição de rede](preview.png)

## Experimento de dois minutos

1. Abra o cenário **Dois líderes, uma decisão** e clique em **Executar**.
2. No tick 65, o líder aceita a reserva B no lado da rede com duas réplicas. A célula tracejada indica uma entrada pendente. Avance até o tick 130 para comparar os dois líderes e seus mandatos.
3. No outro lado, três servidores conseguem eleger um líder e confirmar a reserva C. No tick 140, a conexão é restaurada. Observe o sufixo divergente ser substituído. A reserva A, confirmada antes da falha, permanece em todas as réplicas.
4. Arraste o controle de tempo para repetir um trecho. Clique nas células para inspecionar cada comando ou exporte o rastro em JSON.

O cenário **Queda e recuperação** mostra uma réplica reiniciando com o log preservado. Na **Bancada livre** você escolhe o servidor, envia comandos ao líder, divide a rede e desliga ou religa réplicas. Ao intervir após retroceder o relógio, a nova intervenção substitui o futuro daquela execução.

## Executar localmente

Na pasta do projeto, execute `python -m http.server 8000 --bind 127.0.0.1` e abra [localhost:8000](http://localhost:8000). A interface funciona com módulos JavaScript nativos. Todos os recursos são servidos localmente.

## Engenharia

| Arquivo | Responsabilidade |
| --- | --- |
| `raft.mjs` | Estados de seguidor, candidato e líder. RPCs de voto e replicação, termos, restrição de voto por atualidade do log, confirmação por maioria e reparo de sufixos. |
| `scenarios.mjs` | Agenda as falhas e propostas no relógio virtual. As eleições e os resultados surgem das decisões das réplicas. |
| `ui.mjs` | Desenha a topologia, mensagens em trânsito, matriz dos logs e inspetor. Reconstrói o estado desde a semente para retroceder no tempo. |
| `audit.mjs` | Observa o cluster durante falhas e depois da recuperação. Guarda o histórico de decisões para detectar confirmações incompatíveis. |

Mensagens têm latência pseudoaleatória de um a três ticks. Um tick pode entregar vários pacotes. O modelo usa cinco membros fixos e entradas imutáveis. Desligar uma réplica descarta seu estado volátil e preserva mandato, voto e log em memória simulada. Recarregar a página inicia outra sessão. A implementação cobre o núcleo de eleição e replicação, com escopo de laboratório. Transporte em rede real, snapshots e mudanças de composição estão fora desse escopo.

## Testes e exploração de falhas

Requer Node.js 20 ou superior.

```sh
node --test raft.test.mjs
node stress.mjs 256
```

Cada semente executa 400 ticks com falhas e 200 de recuperação. O observador verifica a unicidade do líder por mandato, a igualdade dos comandos confirmados em cada índice e a convergência final das cinco réplicas. Em caso de divergência, o executor informa a semente. A exploração cobre os históricos gerados e complementa os testes dirigidos.

Base técnica: Diego Ongaro e John Ousterhout, *In Search of an Understandable Consensus Algorithm*, especialmente a figura 2 e as seções 5.2–5.4. [Artigo original](https://raft.github.io/raft.pdf)
