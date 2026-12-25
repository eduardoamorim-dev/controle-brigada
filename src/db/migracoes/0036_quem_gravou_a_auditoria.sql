-- A trilha da plataforma (a auditoria sem empresa) podia ser FORJADA pela
-- aplicação: o papel dela grava auditoria sem empresa, e uma linha
-- "superadmin.removido" escrita por ela saía igual à do comando do servidor.
-- Com a data no futuro, 200 linhas dela ficavam no alto e escondiam as de
-- verdade. Aqui o BANCO passa a anotar quem gravou cada linha, e a leitura
-- da plataforma separa o que o dono gravou do resto.
--
-- Nada aqui dá direito novo ao papel da aplicação (brigada_app).

-- 1. Duas colunas, vazias nas linhas que já existem.
--
-- Sem valor padrão, de propósito: `DEFAULT current_user` carimbaria todas as
-- linhas antigas, inclusive uma forjada, como gravadas por quem roda esta
-- migração (o dono). Linha antiga fica vazia, e a leitura a mostra como
-- "de antes da marca".
ALTER TABLE "auditoria" ADD COLUMN "gravado_por" text;--> statement-breakpoint
ALTER TABLE "auditoria" ADD COLUMN "gravado_pelo_dono" boolean;--> statement-breakpoint

-- 2. Quem preenche é este gatilho, por cima do que vier no INSERT: quem
-- insere não escolhe. Vale para todos, o dono inclusive.
--
-- "gravado_por" é o nome do papel da conexão, para se ler. O que a leitura
-- usa é "gravado_pelo_dono": se, NAQUELA HORA, o papel era o dono da tabela
-- ou tinha os poderes dele (a mesma conta do gatilho da 0033; não há nome de
-- papel escrito aqui). Guardar o fato na hora evita perguntar depois por um
-- papel que pode ter sido apagado ou trocado de nome.
--
-- A função roda com os direitos de QUEM INSERE (SECURITY INVOKER, o padrão):
-- com os do dono (DEFINER), toda linha sairia carimbada como do dono.
--
-- A data também não é de quem insere: para quem NÃO é o dono, "criado_em"
-- é sempre a hora da transação, venha o que vier. Data no futuro punha a
-- linha no alto e escondia as de verdade; data no passado enterrava a linha
-- fora do período que a empresa olha na tela de auditoria. Troca-se a data,
-- e não se recusa a linha: a auditoria vai na mesma transação do ato, e
-- recusar derrubaria o ato inteiro. O dono escolhe a data (semente, conserto
-- e teste), como já escolhe tudo: ele pode mudar a linha depois.
--
-- A aplicação não muda a linha depois: ela não tem UPDATE nem DELETE na
-- auditoria (0001).
CREATE FUNCTION "auditoria_quem_gravou"() RETURNS trigger
  LANGUAGE plpgsql
  SECURITY INVOKER
  SET search_path = pg_catalog
AS $$
BEGIN
  NEW.gravado_por := current_user;
  NEW.gravado_pelo_dono := pg_catalog.pg_has_role(
    current_user,
    (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.oid = TG_RELID),
    'USAGE'
  );
  IF NEW.gravado_pelo_dono IS NOT TRUE THEN
    NEW.criado_em := pg_catalog.now();
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "auditoria_quem_gravou"
  BEFORE INSERT ON "auditoria"
  FOR EACH ROW EXECUTE FUNCTION "auditoria_quem_gravou"();--> statement-breakpoint

-- 3. A leitura da plataforma, refeita. Mudou o que ela devolve, e função não
-- troca de formato: sai a antiga e entra a nova.
DROP FUNCTION "public"."plataforma_auditoria"(timestamptz, integer);--> statement-breakpoint

-- A auditoria sem empresa, mais nova primeiro, em DUAS leituras separadas:
--   "do_dono" verdadeiro: só as linhas que o dono do banco gravou (os
--     comandos do servidor);
--   "do_dono" falso: todas as outras (gravadas pela aplicação, ou de antes
--     da marca).
-- Cada leitura tem o seu limite de 200: linhas da aplicação, por muitas que
-- sejam, não tiram do alto as do dono.
--
-- Por que mostrar as outras em vez de escondê-las: dois comandos de verdade
-- (superadmin:senha e superadmin:liberar-cpf) gravam a trilha pela conexão
-- da aplicação. Escondê-las apagaria atos reais. Quem lê recebe as duas
-- listas, e sabe qual delas a aplicação consegue escrever.
--
-- Linha com data no futuro (de antes do gatilho, ou posta pelo dono) não
-- sai.
--
-- Colunas escritas uma a uma, caminho de busca fixo, nomes com esquema, e
-- os direitos de quem chama: como na 0035.
CREATE FUNCTION "public"."plataforma_auditoria"(
  "desde" timestamptz,
  "limite" integer,
  "do_dono" boolean
)
  RETURNS TABLE (
    "criado_em" timestamptz,
    "acao" text,
    "alvo_tipo" text,
    "alvo_id" text,
    "ator_usuario_id" text,
    "origem" text,
    "conta" text,
    "por" text,
    "gravado_por" text
  )
  LANGUAGE sql
  STABLE
  SECURITY INVOKER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT
      a."criado_em",
      a."acao",
      a."alvo_tipo",
      a."alvo_id",
      a."ator_usuario_id",
      a."dados" ->> 'origem',
      a."dados" ->> 'conta',
      a."dados" ->> 'por',
      a."gravado_por"
    FROM "public"."auditoria" a
    WHERE a."organizacao_id" IS NULL
      AND a."criado_em" >= "desde"
      AND a."criado_em" <= pg_catalog.now()
      AND (a."gravado_pelo_dono" IS TRUE) = coalesce("do_dono", false)
    ORDER BY a."criado_em" DESC, a."id" DESC
    LIMIT least(greatest(coalesce("limite", 200), 1), 200)
  $$;--> statement-breakpoint

-- 4. Quem pode chamar: só o dono. A função é nova, e função nova nasce
-- chamável por todos (PUBLIC): tira-se de novo, e da aplicação pelo nome.
REVOKE ALL ON FUNCTION "public"."plataforma_auditoria"(timestamptz, integer, boolean) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."plataforma_auditoria"(timestamptz, integer, boolean) FROM brigada_app;--> statement-breakpoint
-- A função do gatilho não precisa ser chamável por ninguém: o gatilho roda
-- sem isso.
REVOKE ALL ON FUNCTION "auditoria_quem_gravou"() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION "auditoria_quem_gravou"() FROM brigada_app;
