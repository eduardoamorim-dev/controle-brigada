-- Quem estava desativado continua sem acesso.
-- O dono das tabelas também obedece ao isolamento (FORCE): sem abrir por um
-- instante, o UPDATE não acharia linha nenhuma.
ALTER TABLE membro NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
UPDATE membro SET situacao = 'suspenso' WHERE NOT ativo;
--> statement-breakpoint
ALTER TABLE membro FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

-- Quem aceita um convite ainda não pertence à empresa. Ele mostra ao banco o
-- resumo do token que recebeu por e-mail, e só enxerga aquela linha.
CREATE FUNCTION app_convite() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.convite', true), '') $$;
--> statement-breakpoint
ALTER TABLE convite ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE convite FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON convite
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
CREATE POLICY convite_por_token ON convite FOR SELECT
  USING (app_organizacao_id() IS NULL AND token_hash = app_convite());
