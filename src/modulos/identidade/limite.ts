import "server-only";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db/cliente";
import { prefixoDoIp } from "./prefixo-do-ip";
import { tentativaEntrada } from "./schema";

// Limite de tentativas contra adivinhação de senha.
//
// A tentativa é reservada ANTES de conferir a senha, em uma instrução só.
// Se primeiro olhássemos e só depois gravássemos a falha, muitos pedidos
// simultâneos passariam todos pelo "olhar" antes da primeira gravação.
//
// O bloqueio da conta sempre vence, mas quem sabe o CPF de um colega e erra a
// cada espera o renova. Por isso um aparelho em que a pessoa já entrou (ver
// aparelho.ts) usa um contador só dele, no lugar dos contadores da conta e do
// IP. Em um aparelho novo, o colega ainda consegue atrasar a entrada dela.

// Se o processo cair entre reservar e liquidar, a vaga fica "em andamento".
// Passado este tempo sem nenhuma reserva nova, as em andamento são dadas por
// perdidas. Quem é recusado não renova o relógio, então a fila se desfaz.
export const VALIDADE_DA_RESERVA_S = 60;
const PARADAS_HA_S = 60 * 60 * 24;

const ESPERA_INICIAL_S = 30;
const ESPERA_MAXIMA_S = 15 * 60;

/**
 * - "crescente": passado o limite, cada nova tentativa dobra a espera. A
 *   contagem só zera depois de `esquecerS` sem tentativas, ou com acerto.
 * - "janela": no máximo `limite` tentativas a cada `janelaS`, contadas a
 *   partir da primeira. Acabou a janela, a contagem recomeça.
 * - "falhas-na-janela": como a janela, mas só conta o que falhou. Enquanto a
 *   senha é conferida a tentativa fica "em andamento": segura uma vaga, sem
 *   bloquear ninguém. Falhas mais em andamento nunca passam do limite.
 */
export type Regra =
  | { tipo: "crescente"; limite: number; esquecerS: number }
  | { tipo: "janela"; limite: number; janelaS: number }
  | { tipo: "falhas-na-janela"; limite: number; janelaS: number };

export const REGRAS = {
  // Uma pessoa errando a própria senha.
  conta: { tipo: "crescente", limite: 5, esquecerS: 60 * 60 },
  // A empresa inteira pode sair pelo mesmo IP, e na troca de turno entra junta.
  ip: { tipo: "falhas-na-janela", limite: 100, janelaS: 15 * 60 },
  // Cadastros a partir de um mesmo IP, por hora.
  cadastro: { tipo: "janela", limite: 5, janelaS: 60 * 60 },
  // E-mails para um mesmo endereço, exista conta ou não: poucos por origem,
  // para um terceiro não gastar sozinho a cota do dono, e um teto no total.
  destinatarioPorIp: { tipo: "janela", limite: 3, janelaS: 60 * 60 },
  destinatario: { tipo: "janela", limite: 10, janelaS: 60 * 60 },
  // Pedidos de reenvio do link a partir de um mesmo IP.
  reenvio: { tipo: "janela", limite: 10, janelaS: 60 * 60 },
  // "Esqueci a senha": e-mails por origem e no total, com chaves próprias, para
  // quem esgota o cadastro não travar a recuperação.
  senhaPorIp: { tipo: "janela", limite: 3, janelaS: 15 * 60 },
  senhaPorDestinatario: { tipo: "janela", limite: 10, janelaS: 60 * 60 },
  // Pedidos a partir de um mesmo IP, seja qual for o e-mail.
  pedidoDeSenha: { tipo: "janela", limite: 10, janelaS: 60 * 60 },
  // Envios da senha nova por um mesmo link.
  novaSenha: { tipo: "janela", limite: 5, janelaS: 15 * 60 },
  // Quem pegou uma sessão aberta não adivinha a senha atual à vontade.
  trocaDeSenha: { tipo: "crescente", limite: 5, esquecerS: 60 * 60 },
  // Acessos por CPF criados (e senhas geradas) por uma empresa, por dia.
  // Também limita quem tenta descobrir quais CPFs têm conta.
  acessosDaEmpresa: { tipo: "janela", limite: 200, janelaS: 24 * 60 * 60 },
  // O mesmo, por quem faz e de onde: criar empresa é de graça.
  acessosDoUsuario: { tipo: "janela", limite: 100, janelaS: 24 * 60 * 60 },
  acessosDoIp: { tipo: "janela", limite: 150, janelaS: 24 * 60 * 60 },
  // Recusas de CPF que já tem conta: é o que alguém testaria em massa.
  recusasDoUsuario: { tipo: "janela", limite: 5, janelaS: 24 * 60 * 60 },
  recusasDoIp: { tipo: "janela", limite: 10, janelaS: 24 * 60 * 60 },
  recusasDaEmpresa: { tipo: "janela", limite: 10, janelaS: 24 * 60 * 60 },
  // Convites por e-mail de uma empresa, por dia.
  convitesDaEmpresa: { tipo: "janela", limite: 100, janelaS: 24 * 60 * 60 },
  // PROVISÓRIO. Pavimentos guardados no aparelho para a ronda sem sinal, por
  // pessoa: cada um é uma leitura cara, e folga não falta (uma ronda grande
  // tem uma ou duas dezenas de pavimentos).
  pacotesDaRonda: { tipo: "janela", limite: 60, janelaS: 60 * 60 },
  // PROVISÓRIO. Fichas de brigadista abertas por uma pessoa: cada uma são
  // várias leituras, e sessenta de uma vez seguraram o servidor por segundos.
  // Trinta por minuto sobra para quem percorre a lista clicando.
  fichasDoBrigadista: { tipo: "janela", limite: 30, janelaS: 60 },
  // PROVISÓRIO. Gravações dos dados da empresa por uma pessoa: o nome muda
  // raramente, e cada tentativa entra na fila de gravação da empresa.
  dadosDaEmpresa: { tipo: "janela", limite: 10, janelaS: 60 * 60 },
} as const satisfies Record<string, Regra>;

function resumo(valor: string): string {
  return createHash("sha256").update(valor).digest("hex").slice(0, 40);
}

export type Contador = { chave: string; regra: Regra };

export function contadorDaConta(identificador: string): Contador {
  const chave = `conta:${resumo(identificador.trim().toLowerCase())}`;
  return { chave, regra: REGRAS.conta };
}

export function contadorDoIp(ip: string): Contador {
  return { chave: `ip:${resumo(prefixoDoIp(ip))}`, regra: REGRAS.ip };
}

export function contadorDoCadastro(ip: string): Contador {
  const chave = `cadastro:${resumo(prefixoDoIp(ip))}`;
  return { chave, regra: REGRAS.cadastro };
}

export function contadorDoDestinatario(email: string): Contador {
  const chave = `destinatario:${resumo(email.trim().toLowerCase())}`;
  return { chave, regra: REGRAS.destinatario };
}

export function contadorDoDestinatarioPorIp(
  email: string,
  ip: string,
): Contador {
  const origem = `${email.trim().toLowerCase()}|${prefixoDoIp(ip)}`;
  const chave = `destinatario-ip:${resumo(origem)}`;
  return { chave, regra: REGRAS.destinatarioPorIp };
}

export function contadorDoReenvio(ip: string): Contador {
  return { chave: `reenvio:${resumo(prefixoDoIp(ip))}`, regra: REGRAS.reenvio };
}

export function contadoresDoPedidoDeSenha(email: string, ip: string) {
  const alvo = email.trim().toLowerCase();
  const origem = prefixoDoIp(ip);
  const porIp: Contador = {
    chave: `senha-ip:${resumo(`${alvo}|${origem}`)}`,
    regra: REGRAS.senhaPorIp,
  };
  const total: Contador = {
    chave: `senha-para:${resumo(alvo)}`,
    regra: REGRAS.senhaPorDestinatario,
  };
  return [porIp, total];
}

export function contadorDoPedidoDeSenha(ip: string): Contador {
  const chave = `pedido-senha:${resumo(prefixoDoIp(ip))}`;
  return { chave, regra: REGRAS.pedidoDeSenha };
}

export function contadorDaNovaSenha(token: string): Contador {
  return { chave: `nova-senha:${resumo(token)}`, regra: REGRAS.novaSenha };
}

/** Conta + aparelho: o id já é de uma conta só. Mesma regra da conta. */
export function contadorDoAparelho(aparelhoId: string): Contador {
  return { chave: `aparelho:${resumo(aparelhoId)}`, regra: REGRAS.conta };
}

// Por sessão, e não por usuário: quem pegou uma sessão aberta esgota as
// próprias tentativas sem impedir o dono de trocar a senha na dele.
export function contadorDaTrocaDeSenha(sessaoId: string): Contador {
  return { chave: `senha:${resumo(sessaoId)}`, regra: REGRAS.trocaDeSenha };
}

type Quem = { organizacaoId: string; usuarioId: string; ip: string };

/** Acessos por CPF criados e senhas geradas: empresa, pessoa e origem. */
export function contadoresDosAcessos(quem: Quem): Contador[] {
  return [
    {
      chave: `acessos:${resumo(quem.organizacaoId)}`,
      regra: REGRAS.acessosDaEmpresa,
    },
    {
      chave: `acessos-de:${resumo(quem.usuarioId)}`,
      regra: REGRAS.acessosDoUsuario,
    },
    {
      chave: `acessos-ip:${resumo(prefixoDoIp(quem.ip))}`,
      regra: REGRAS.acessosDoIp,
    },
  ];
}

export function contadoresDasRecusasDeCpf(quem: Quem): Contador[] {
  return [
    {
      chave: `recusas:${resumo(quem.organizacaoId)}`,
      regra: REGRAS.recusasDaEmpresa,
    },
    {
      chave: `recusas-de:${resumo(quem.usuarioId)}`,
      regra: REGRAS.recusasDoUsuario,
    },
    {
      chave: `recusas-ip:${resumo(prefixoDoIp(quem.ip))}`,
      regra: REGRAS.recusasDoIp,
    },
  ];
}

export function contadorDosConvitesDaEmpresa(organizacaoId: string): Contador {
  const chave = `convites:${resumo(organizacaoId)}`;
  return { chave, regra: REGRAS.convitesDaEmpresa };
}

export function contadorDosPacotesDaRonda(quem: {
  organizacaoId: string;
  usuarioId: string;
}): Contador {
  const chave = `pacotes:${resumo(`${quem.organizacaoId}:${quem.usuarioId}`)}`;
  return { chave, regra: REGRAS.pacotesDaRonda };
}

type DaEmpresa = { organizacaoId: string; usuarioId: string };

export function contadorDasFichas(quem: DaEmpresa): Contador {
  const chave = `fichas:${resumo(`${quem.organizacaoId}:${quem.usuarioId}`)}`;
  return { chave, regra: REGRAS.fichasDoBrigadista };
}

export function contadorDosDadosDaEmpresa(quem: DaEmpresa): Contador {
  const chave = `dados-da-empresa:${resumo(`${quem.organizacaoId}:${quem.usuarioId}`)}`;
  return { chave, regra: REGRAS.dadosDaEmpresa };
}

/** Comprovante de uma tentativa contada, para poder devolvê-la. */
export type Reserva = {
  contador: Contador;
  /** O bloqueio que esta reserva deixou gravado, se deixou. */
  bloqueadoAte: string | null;
  janelaInicio: string;
};

export type Resultado =
  | { liberado: true; reservas: Reserva[] }
  | { liberado: false; espera: number };

type Linha = { bloqueado_ate: string | null; janela_inicio: string };

/** Comando que reserva a vaga. Sem linha de volta = não há vaga. */
function comandoDeReserva({ chave, regra }: Contador) {
  // `t` é a linha como estava. O Postgres trava a linha, então pedidos
  // simultâneos fazem fila e cada um vê o que o anterior gravou.
  if (regra.tipo === "crescente") {
    const falhas = sql`CASE
      WHEN t.ultima_falha < now() - make_interval(secs => ${regra.esquecerS}::int) THEN 1
      ELSE t.falhas + 1 END`;
    const bloqueio = sql`CASE WHEN ${falhas} >= ${regra.limite}::int
      THEN now() + make_interval(secs => least(
        ${ESPERA_INICIAL_S}::int * power(2, least(${falhas} - ${regra.limite}::int, 10)),
        ${ESPERA_MAXIMA_S}::int)) END`;
    // Na primeira vez não há linha anterior: o bloqueio é calculado à parte.
    const primeiroBloqueio =
      regra.limite <= 1
        ? sql`now() + make_interval(secs => ${ESPERA_INICIAL_S}::int)`
        : sql`NULL`;
    return sql`
      INSERT INTO tentativa_entrada AS t (chave, falhas, bloqueado_ate)
      VALUES (${chave}, 1, ${primeiroBloqueio})
      ON CONFLICT (chave) DO UPDATE SET
        falhas = ${falhas},
        ultima_falha = now(),
        bloqueado_ate = ${bloqueio}
      WHERE t.bloqueado_ate IS NULL OR t.bloqueado_ate <= now()
      RETURNING bloqueado_ate::text, janela_inicio::text`;
  }

  const venceu = sql`t.janela_inicio <= now() - make_interval(secs => ${regra.janelaS}::int)`;
  const janelaInicio = sql`CASE WHEN ${venceu} THEN now() ELSE t.janela_inicio END`;

  if (regra.tipo === "falhas-na-janela") {
    const emAndamento = sql`CASE
      WHEN ${venceu} OR t.ultima_falha <= now() - make_interval(secs => ${VALIDADE_DA_RESERVA_S}::int)
      THEN 0 ELSE t.em_andamento END`;
    return sql`
      INSERT INTO tentativa_entrada AS t (chave, falhas, em_andamento)
      VALUES (${chave}, 0, 1)
      ON CONFLICT (chave) DO UPDATE SET
        falhas = CASE WHEN ${venceu} THEN 0 ELSE t.falhas END,
        em_andamento = ${emAndamento} + 1,
        ultima_falha = now(),
        janela_inicio = ${janelaInicio},
        bloqueado_ate = NULL
      WHERE ${venceu} OR t.falhas + ${emAndamento} < ${regra.limite}::int
      RETURNING bloqueado_ate::text, janela_inicio::text`;
  }

  const falhas = sql`CASE WHEN ${venceu} THEN 1 ELSE t.falhas + 1 END`;
  const primeiroBloqueio =
    regra.limite <= 1
      ? sql`now() + make_interval(secs => ${regra.janelaS}::int)`
      : sql`NULL`;
  return sql`
    INSERT INTO tentativa_entrada AS t (chave, falhas, bloqueado_ate)
    VALUES (${chave}, 1, ${primeiroBloqueio})
    ON CONFLICT (chave) DO UPDATE SET
      falhas = ${falhas},
      ultima_falha = now(),
      janela_inicio = ${janelaInicio},
      bloqueado_ate = CASE WHEN ${falhas} >= ${regra.limite}::int
        THEN ${janelaInicio} + make_interval(secs => ${regra.janelaS}::int) END
    WHERE t.bloqueado_ate IS NULL OR t.bloqueado_ate <= now()
    RETURNING bloqueado_ate::text, janela_inicio::text`;
}

async function reservar(
  contador: Contador,
): Promise<Reserva | { espera: number }> {
  const { rows } = await db.execute<Linha>(comandoDeReserva(contador));
  const linha = rows[0];
  if (linha) {
    return {
      contador,
      bloqueadoAte: linha.bloqueado_ate,
      janelaInicio: linha.janela_inicio,
    };
  }

  // Bloqueado: espera o bloqueio. Só com as vagas ocupadas: elas costumam
  // liberar em um instante, mas o prazo que podemos prometer é o da validade.
  const atual = await db.execute<{ espera: number }>(sql`
    SELECT ceil(extract(epoch FROM coalesce(
      bloqueado_ate,
      ultima_falha + make_interval(secs => ${VALIDADE_DA_RESERVA_S}::int)
    ) - now()))::int AS espera
    FROM tentativa_entrada WHERE chave = ${contador.chave}
  `);
  return { espera: Math.max(1, Number(atual.rows[0]?.espera ?? 1)) };
}

/**
 * Conta a tentativa em todos os contadores. Se algum estiver bloqueado,
 * nada fica contado e a resposta diz quanto esperar.
 */
export async function reservarTentativa(
  ...contadores: Contador[]
): Promise<Resultado> {
  const reservas: Reserva[] = [];
  for (const contador of contadores) {
    const reserva = await reservar(contador);
    if ("espera" in reserva) {
      await devolverTentativas(reservas);
      return { liberado: false, espera: reserva.espera };
    }
    reservas.push(reserva);
  }
  return { liberado: true, reservas };
}

/**
 * A tentativa falhou por culpa de quem tentou. Nas regras que contam ao
 * reservar, não há o que fazer: ela já está contada.
 */
export async function confirmarFalha(reservas: Reserva[]): Promise<void> {
  for (const { contador, janelaInicio } of reservas) {
    const { regra, chave } = contador;
    if (regra.tipo !== "falhas-na-janela") continue;
    await db.execute(sql`
      UPDATE tentativa_entrada SET
        falhas = falhas + 1,
        em_andamento = greatest(em_andamento - 1, 0),
        bloqueado_ate = CASE WHEN falhas + 1 >= ${regra.limite}::int
          THEN janela_inicio + make_interval(secs => ${regra.janelaS}::int) END
      WHERE chave = ${chave} AND janela_inicio = ${janelaInicio}::timestamptz
    `);
  }
}

/**
 * Desfaz reservas que não devem contar: entrada certa (no IP) ou falha que
 * não foi culpa de quem tentou.
 */
export async function devolverTentativas(reservas: Reserva[]): Promise<void> {
  for (const { contador, bloqueadoAte, janelaInicio } of reservas) {
    const { regra, chave } = contador;
    // A janela precisa ser a mesma da reserva: uma reserva esquecida (processo
    // que caiu) some sozinha quando a janela vira.
    const mesmaLinha = sql`chave = ${chave} AND janela_inicio = ${janelaInicio}::timestamptz`;
    if (regra.tipo === "falhas-na-janela") {
      await db.execute(sql`
        UPDATE tentativa_entrada
        SET em_andamento = greatest(em_andamento - 1, 0)
        WHERE ${mesmaLinha}
      `);
      continue;
    }
    // Desconta uma, sem zerar: uma conta válida não pode servir para limpar
    // o contador do IP.
    await db.execute(sql`
      UPDATE tentativa_entrada SET
        falhas = greatest(falhas - 1, 0),
        bloqueado_ate = CASE
          WHEN falhas - 1 < ${regra.limite}::int
            OR bloqueado_ate = ${bloqueadoAte}::timestamptz THEN NULL
          ELSE bloqueado_ate END
      WHERE ${mesmaLinha}
    `);
  }
}

/** Zera o contador, depois de um acerto. */
export async function limparTentativas(contador: Contador): Promise<void> {
  await db
    .delete(tentativaEntrada)
    .where(eq(tentativaEntrada.chave, contador.chave));
}

/**
 * Apaga as contagens paradas há mais de um dia: nenhuma regra olha tão longe.
 * Para uma tarefa diária, quando houver agendador (pg-boss). Devolve quantas
 * linhas saíram.
 */
export async function apagarTentativasParadas(): Promise<number> {
  const { rowCount } = await db.execute(sql`
    DELETE FROM tentativa_entrada
    WHERE ultima_falha < now() - make_interval(secs => ${PARADAS_HA_S}::int)
      AND (bloqueado_ate IS NULL OR bloqueado_ate <= now())
  `);
  return rowCount ?? 0;
}

/** "2 minutos", "30 segundos" */
export function descreverEspera(segundos: number): string {
  if (segundos === 1) return "1 segundo";
  if (segundos < 60) return `${segundos} segundos`;
  const minutos = Math.ceil(segundos / 60);
  return minutos === 1 ? "1 minuto" : `${minutos} minutos`;
}
