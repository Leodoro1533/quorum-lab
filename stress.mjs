import {auditSeed} from "./audit.mjs";
const count=Number(process.argv[2] ?? 256);
if (!Number.isSafeInteger(count) || count<1) throw Error("Informe uma quantidade positiva de sementes");
let observations=0;
for(let seed=1;seed<=count;seed++){
  try { observations+=auditSeed(seed); }
  catch (cause) { throw new Error("Falha reproduzível na semente "+seed,{cause}); }
}
console.log(JSON.stringify({sementes:count,ticks:count*600,observacoesDeReplica:observations},null,2));
