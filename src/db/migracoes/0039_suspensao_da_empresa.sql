-- Suspender uma empresa (só o dono do banco, pelos comandos do servidor).
-- Aplicar ANTES do código novo: toda montagem de sessão passa a ler a coluna.
--
-- A coluna: preenchida quer dizer suspensa, e desde quando. Fica na própria
-- empresa de propósito: a leitura vem junto da que o sistema já faz, e não há
-- como a linha "sumir" e a suspensa parecer ativa.
ALTER TABLE "organizacao" ADD COLUMN "suspensa_desde" timestamp with time zone;--> statement-breakpoint

-- A aplicação LÊ a coluna e não grava: senão o Master reativaria a própria
-- empresa. O UPDATE da tabela inteira sai e volta só no que a tela edita
-- (campo editável novo precisa do próprio GRANT). O DELETE sai junto: apagar
-- a empresa levava em cascata quase tudo, nenhum código usa, e era o jeito de
-- sair da suspensão destruindo os dados. O INSERT fica como está: o Drizzle
-- escreve todas as colunas, com "default", e o pior que se consegue é uma
-- empresa nascer suspensa.
REVOKE UPDATE, DELETE, TRUNCATE ON "organizacao" FROM brigada_app;--> statement-breakpoint
GRANT UPDATE ("nome") ON "organizacao" TO brigada_app;--> statement-breakpoint

-- As duas leituras da plataforma ganham uma coluna cada. Função não muda o
-- que devolve: saem e entram de novo, e função nova nasce chamável por todos,
-- então os direitos são tirados outra vez.
DROP FUNCTION "public"."plataforma_empresas"();--> statement-breakpoint
CREATE FUNCTION "public"."plataforma_empresas"()
  RETURNS TABLE (
    "id" uuid,
    "nome" text,
    "criado_em" timestamptz,
    "suspensa_desde" timestamptz
  )
  LANGUAGE sql
  STABLE
  SECURITY INVOKER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT o."id", o."nome", o."criado_em", o."suspensa_desde"
    FROM "public"."organizacao" o
    ORDER BY o."criado_em", o."id"
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."plataforma_empresas"() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."plataforma_empresas"() FROM brigada_app;--> statement-breakpoint

-- A trilha da plataforma passa a devolver o motivo, a quarta chave com nome
-- que sai do detalhe. O resto é a função da 0037, sem mudança.
DROP FUNCTION "public"."plataforma_auditoria"(timestamptz, timestamptz, uuid, integer, boolean, boolean);--> statement-breakpoint
CREATE FUNCTION "public"."plataforma_auditoria"(
  "desde" timestamptz,
  "ate" timestamptz,
  "ate_id" uuid,
  "limite" integer,
  "do_dono" boolean,
  "com_leituras" boolean
)
  RETURNS TABLE (
    "id" uuid,
    "criado_em" timestamptz,
    "acao" text,
    "alvo_tipo" text,
    "alvo_id" text,
    "ator_usuario_id" text,
    "origem" text,
    "conta" text,
    "por" text,
    "gravado_por" text,
    "motivo" text
  )
  LANGUAGE sql
  STABLE
  SECURITY INVOKER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT
      a."id",
      a."criado_em",
      a."acao",
      a."alvo_tipo",
      a."alvo_id",
      a."ator_usuario_id",
      a."dados" ->> 'origem',
      a."dados" ->> 'conta',
      a."dados" ->> 'por',
      a."gravado_por",
      a."dados" ->> 'motivo'
    FROM "public"."auditoria" a
    WHERE a."organizacao_id" IS NULL
      AND a."criado_em" >= "desde"
      AND a."criado_em" <= pg_catalog.now()
      AND (
        "ate" IS NULL
        OR a."criado_em" < "ate"
        OR (a."criado_em" = "ate" AND a."id" < "ate_id")
      )
      AND (a."gravado_pelo_dono" IS TRUE) = coalesce("do_dono", false)
      AND (
        coalesce("com_leituras", false)
        OR a."gravado_pelo_dono" IS NOT TRUE
        OR a."acao" NOT IN (
          'plataforma.auditoria_lida',
          'plataforma.empresas_listadas'
        )
      )
    ORDER BY a."criado_em" DESC, a."id" DESC
    LIMIT least(greatest(coalesce("limite", 200), 1), 200)
  $$;--> statement-breakpoint

-- Quem pode chamar: só o dono. A função é nova, e função nova nasce chamável
-- por todos (PUBLIC): tira-se de novo, e da aplicação pelo nome.
REVOKE ALL ON FUNCTION "public"."plataforma_auditoria"(timestamptz, timestamptz, uuid, integer, boolean, boolean) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."plataforma_auditoria"(timestamptz, timestamptz, uuid, integer, boolean, boolean) FROM brigada_app;
