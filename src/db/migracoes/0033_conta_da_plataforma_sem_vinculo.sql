-- A conta da plataforma (user.super_admin) nunca tem vínculo com empresa, e
-- conta com vínculo nunca ganha a marca. Vale para o SQL à mão e para o
-- código que esquecer a regra.
--
-- Como: `membro` ganha uma coluna que é sempre falsa, e uma chave que exige
-- em `user` o par (conta, falso). Vínculo novo de conta marcada não acha o
-- par. Marcar uma conta que tem vínculo (qualquer situação: convidado, ativo
-- ou suspenso) deixaria o vínculo sem par. O banco recusa os dois.
--
-- Chave, e não gatilho: a conferência de chave estrangeira não depende de
-- papel nenhum nem do isolamento por empresa. Um gatilho precisaria LER
-- `membro`, e o que ele enxerga depende de quem o roda: como quem chama (a
-- aplicação), sem a empresa certa no contexto, não acha o vínculo e deixa
-- passar; como o dono do banco (SECURITY DEFINER), só funciona se o dono
-- furar o isolamento, o que depende de como o banco de produção for criado.
--
-- Não reescreve `membro`: coluna nova com valor constante. A chave confere
-- as linhas de hoje ao ser criada: se já existir conta marcada COM vínculo,
-- esta migração PARA com erro em `membro_nunca_da_plataforma_fk`, sem apagar
-- nem desmarcar nada. Quem decide o que fazer com essa conta é uma pessoa.

-- O alvo da chave. `id` já é único sozinho; o par existe só para ser apontado.
ALTER TABLE "user" ADD CONSTRAINT "user_id_super_admin_uq" UNIQUE("id","super_admin");--> statement-breakpoint
ALTER TABLE "membro" ADD COLUMN "conta_da_plataforma" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "membro" ADD CONSTRAINT "membro_nunca_da_plataforma_ck" CHECK ("membro"."conta_da_plataforma" = false);--> statement-breakpoint
-- Apagar a conta continua levando os vínculos junto, como a chave antiga.
ALTER TABLE "membro" ADD CONSTRAINT "membro_nunca_da_plataforma_fk" FOREIGN KEY ("usuario_id","conta_da_plataforma") REFERENCES "public"."user"("id","super_admin") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- Segunda parte: só o DONO do banco põe ou tira a marca. A tabela `user` não
-- tem isolamento por empresa, e o papel da aplicação tinha INSERT e UPDATE
-- nela inteira: `update "user" set super_admin = true` numa conta sem vínculo
-- era aceito, e só a biblioteca de login (campo sem entrada) segurava.
--
-- Gatilho, e não permissão por coluna: tanto a biblioteca de login quanto o
-- Drizzle listam `super_admin` no INSERT (com o valor padrão), e sem INSERT
-- na coluna nenhuma conta nasceria. Este gatilho não lê tabela nenhuma: olha
-- só a linha e quem está gravando, então o isolamento não o atrapalha.
-- "Dono" é o dono da tabela, ou papel que tenha os poderes dele; não há nome
-- de papel escrito aqui.
CREATE FUNCTION "user_marca_so_pelo_dono"() RETURNS trigger
  LANGUAGE plpgsql
  SET search_path = pg_catalog
AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.super_admin)
     OR (TG_OP = 'UPDATE' AND NEW.super_admin IS DISTINCT FROM OLD.super_admin)
  THEN
    IF NOT pg_catalog.pg_has_role(
      current_user,
      (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.oid = TG_RELID),
      'USAGE'
    ) THEN
      RAISE EXCEPTION 'A marca de conta da plataforma só muda pelo dono do banco.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "user_marca_so_pelo_dono"
  BEFORE INSERT OR UPDATE ON "user"
  FOR EACH ROW EXECUTE FUNCTION "user_marca_so_pelo_dono"();
