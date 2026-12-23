-- Isolamento por empresa (Row-Level Security).
--
-- A aplicação informa, no começo de cada transação, quem está agindo e em
-- qual empresa (ver comContexto em src/db/cliente.ts). As regras abaixo
-- fazem o próprio banco recusar qualquer linha de outra empresa, mesmo que
-- o código da aplicação esqueça um filtro.
--
-- Sem contexto informado, as tabelas não devolvem nenhuma linha.

CREATE FUNCTION app_organizacao_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.organizacao_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app_usuario_id() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.usuario_id', true), '') $$;
--> statement-breakpoint

-- Tabelas em que toda linha pertence a uma empresa.
DO $$
DECLARE
  tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY[
    'unidade', 'edificacao', 'cargo', 'cargo_permissao',
    'atribuicao_cargo', 'permissao_avulsa'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tabela);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tabela);
    EXECUTE format(
      'CREATE POLICY da_empresa ON %I
         USING (organizacao_id = app_organizacao_id())
         WITH CHECK (organizacao_id = app_organizacao_id())',
      tabela
    );
  END LOOP;
END $$;
--> statement-breakpoint

-- Membro: a pessoa enxerga os próprios vínculos (para o sistema descobrir
-- em quais empresas ela está), e a empresa em uso enxerga os seus membros.
ALTER TABLE membro ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE membro FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY membro_ver ON membro FOR SELECT
  USING (organizacao_id = app_organizacao_id() OR usuario_id = app_usuario_id());
--> statement-breakpoint
CREATE POLICY membro_inserir ON membro FOR INSERT
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
CREATE POLICY membro_alterar ON membro FOR UPDATE
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
CREATE POLICY membro_excluir ON membro FOR DELETE
  USING (organizacao_id = app_organizacao_id());
--> statement-breakpoint

-- Organização: visível quando é a empresa em uso ou quando a pessoa é
-- membro dela.
ALTER TABLE organizacao ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE organizacao FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY organizacao_ver ON organizacao FOR SELECT
  USING (
    id = app_organizacao_id()
    OR id IN (SELECT m.organizacao_id FROM membro m WHERE m.usuario_id = app_usuario_id())
  );
--> statement-breakpoint
CREATE POLICY organizacao_inserir ON organizacao FOR INSERT
  WITH CHECK (id = app_organizacao_id());
--> statement-breakpoint
CREATE POLICY organizacao_alterar ON organizacao FOR UPDATE
  USING (id = app_organizacao_id())
  WITH CHECK (id = app_organizacao_id());
--> statement-breakpoint
CREATE POLICY organizacao_excluir ON organizacao FOR DELETE
  USING (id = app_organizacao_id());
--> statement-breakpoint

-- Auditoria: a empresa lê o que é dela e só acrescenta. Ninguém altera
-- nem apaga pela aplicação.
ALTER TABLE auditoria ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE auditoria FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY auditoria_ver ON auditoria FOR SELECT
  USING (organizacao_id = app_organizacao_id());
--> statement-breakpoint
CREATE POLICY auditoria_inserir ON auditoria FOR INSERT
  WITH CHECK (organizacao_id IS NULL OR organizacao_id = app_organizacao_id());
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON auditoria FROM brigada_app;
