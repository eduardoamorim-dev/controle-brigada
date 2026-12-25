// A chave da fila da empresa (trava de aviso do banco). Num arquivo sem
// importar nada: usam a aplicação (equipe.ts) e os comandos do dono, que não
// podem puxar a conexão da aplicação. Se os dois não usarem a MESMA chave,
// suspender não espera quem está no meio de uma mudança.
export const chaveDaFila = (organizacaoId: string) => `equipe:${organizacaoId}`;
