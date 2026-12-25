import "server-only";
import { Client } from "pg";

// A conexão do DONO do banco, para os comandos do super admin no servidor.
// É a única parte da aplicação que a usa, e só roteiro de `scripts/` importa
// este arquivo (plataforma.test.ts segura isso): nenhuma tela e nenhuma ação
// chegam aqui.
//
// Por que o dono, e não a conexão da aplicação: só o dono põe e tira a marca
// de super admin (gatilho da migração 0033), e só ele lê a lista de empresas
// e a auditoria sem empresa (regras da 0035).

/** O mínimo de uma conexão que estes comandos usam. */
export type Dono = {
  query<T = Record<string, unknown>>(
    sql: string,
    valores?: unknown[],
  ): Promise<{ rows: T[]; rowCount: number | null }>;
};

/** Recusa com frase pronta para o terminal, sem dado de conexão. */
export class RecusaDoComando extends Error {}

export const SEM_ENDERECO =
  "Falta DATABASE_URL_MIGRACAO: este comando roda com a conexão do dono do banco.";
export const NAO_E_O_DONO =
  "Esta conexão não é a do dono do banco. O comando não roda com a conexão da aplicação. Nada foi feito.";
export const DONO_SEM_LEITURA =
  "O dono do banco não tem as regras de leitura da plataforma (migração 0035) nem passa por cima do isolamento. Sem isso a lista viria vazia sem ser verdade. Confira se as migrações rodaram com este mesmo papel. Nada foi feito.";

/**
 * Confere, no próprio banco, que quem está conectado é o dono das tabelas e
 * que ele consegue ler o que os comandos leem. Antes de qualquer leitura ou
 * gravação.
 *
 * A primeira conferência é a mesma do gatilho da 0033 (ser o dono da tabela
 * `user`, ou membro dele): olhar o endereço da conexão não prova nada.
 *
 * A segunda existe porque o isolamento forçado vale também para o dono: sem
 * as duas regras da 0035 (ou sem ser superusuário), ele leria ZERO empresas e
 * o comando diria "nenhuma empresa" sem ser verdade. Melhor parar e dizer.
 */
export async function conferirDono(dono: Dono): Promise<void> {
  const { rows } = await dono.query<{
    dono: boolean;
    passa: boolean;
    regras: number;
  }>(
    `select
       pg_catalog.pg_has_role(
         current_user,
         (select c.relowner from pg_catalog.pg_class c
           where c.oid = 'public."user"'::regclass),
         'USAGE'
       ) as dono,
       (select r.rolsuper or r.rolbypassrls from pg_catalog.pg_roles r
         where r.rolname = current_user) as passa,
       (select count(*)::int from pg_catalog.pg_policies p
         where p.schemaname = 'public'
           and p.cmd = 'SELECT'
           and (p.tablename, p.policyname) in (
             ('organizacao', 'organizacao_dono_ver'),
             ('auditoria', 'auditoria_plataforma_dono_ver')
           )
           and exists (
             select 1 from unnest(p.roles) papel
             where pg_catalog.pg_has_role(current_user, papel, 'MEMBER')
           )) as regras`,
  );
  const lido = rows[0];
  if (!lido?.dono) throw new RecusaDoComando(NAO_E_O_DONO);
  if (!lido.passa && lido.regras !== 2) {
    throw new RecusaDoComando(DONO_SEM_LEITURA);
  }
}

/**
 * Abre a conexão do dono, confere e entrega. Quem chama fecha.
 *
 * Erro de conexão nunca sobe com a mensagem original: ela pode trazer o
 * endereço, e o endereço leva a senha do dono.
 */
export async function abrirDono(
  endereco: string | undefined = process.env.DATABASE_URL_MIGRACAO,
): Promise<Client> {
  if (!endereco) throw new RecusaDoComando(SEM_ENDERECO);
  const cliente = new Client({ connectionString: endereco });
  // Conexão que cai sem ouvinte derruba o processo e imprime os dados dela.
  cliente.on("error", () => {});
  try {
    await cliente.connect();
  } catch (erro) {
    const codigo = (erro as { code?: string }).code ?? "sem código";
    throw new RecusaDoComando(
      `Não consegui conectar como dono do banco (${codigo}). Nada foi feito.`,
    );
  }
  try {
    await conferirDono(cliente);
  } catch (erro) {
    await cliente.end().catch(() => {});
    throw erro;
  }
  return cliente;
}

/** Tudo ou nada, na conexão do dono. */
export async function emTransacao<T>(
  dono: Dono,
  fazer: () => Promise<T>,
): Promise<T> {
  await dono.query("begin");
  try {
    const resultado = await fazer();
    await dono.query("commit");
    return resultado;
  } catch (erro) {
    await dono.query("rollback").catch(() => {});
    throw erro;
  }
}
