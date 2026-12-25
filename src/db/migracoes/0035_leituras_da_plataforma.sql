-- Leituras da plataforma, para os comandos do super admin no servidor
-- (empresas:listar e auditoria:plataforma). Não há tela: quem chama é o dono
-- do banco, pela conexão das migrações. Nada aqui dá direito novo ao papel
-- da aplicação (brigada_app).
--
-- São quatro coisas: duas regras de leitura só para o dono do banco e duas
-- funções com as colunas contadas.

-- 1. Regras de leitura SÓ para o papel que roda esta migração (o dono).
--
-- As tabelas de empresa têm isolamento FORÇADO: ele vale também para o dono.
-- Em desenvolvimento o dono é superusuário e passa por cima; em produção, se
-- ele não for, não enxergava empresa nenhuma (o rondas:virar-mes parava com
-- "nenhuma empresa visível") nem linha de auditoria nenhuma. Estas duas regras
-- dizem, por escrito, o que o dono lê sem ser superusuário e sem BYPASSRLS:
-- a lista de empresas, e a auditoria que não é de empresa alguma.
--
-- Não é poder novo: o dono das tabelas já pode trocar as regras. E não vale
-- para a aplicação: a regra tem dono no nome (TO), e brigada_app não é ele.
CREATE POLICY "organizacao_dono_ver" ON "organizacao" FOR SELECT
  TO CURRENT_USER
  USING (true);
--> statement-breakpoint
-- Só as linhas SEM empresa. A auditoria de cada empresa continua fora do
-- alcance do dono que não seja superusuário.
CREATE POLICY "auditoria_plataforma_dono_ver" ON "auditoria" FOR SELECT
  TO CURRENT_USER
  USING ("organizacao_id" IS NULL);
--> statement-breakpoint

-- 2. As funções. Colunas escritas uma a uma: coluna nova na tabela não
-- aparece aqui por esquecimento. Caminho de busca fixo e nomes com esquema.
-- Rodam com os direitos de quem chama (SECURITY INVOKER): não emprestam
-- direito de ninguém. Quando houver tela, será outra migração, com a
-- conferência da marca dentro da função.

-- As empresas: id, nome e quando foi criada. Nada de pessoa.
CREATE FUNCTION "public"."plataforma_empresas"()
  RETURNS TABLE ("id" uuid, "nome" text, "criado_em" timestamptz)
  LANGUAGE sql
  STABLE
  SECURITY INVOKER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT o."id", o."nome", o."criado_em"
    FROM "public"."organizacao" o
    ORDER BY o."criado_em", o."id"
  $$;
--> statement-breakpoint
-- A auditoria sem empresa, mais nova primeiro. Do detalhe (texto livre) saem
-- só três chaves com nome: de onde veio o ato, a conta de que ele trata e
-- quem o fez. O detalhe inteiro não sai. No máximo 200 linhas por chamada.
CREATE FUNCTION "public"."plataforma_auditoria"("desde" timestamptz, "limite" integer)
  RETURNS TABLE (
    "criado_em" timestamptz,
    "acao" text,
    "alvo_tipo" text,
    "alvo_id" text,
    "ator_usuario_id" text,
    "origem" text,
    "conta" text,
    "por" text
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
      a."dados" ->> 'por'
    FROM "public"."auditoria" a
    WHERE a."organizacao_id" IS NULL
      AND a."criado_em" >= "desde"
    ORDER BY a."criado_em" DESC, a."id" DESC
    LIMIT least(greatest(coalesce("limite", 200), 1), 200)
  $$;
--> statement-breakpoint

-- 3. Quem pode chamar: só o dono. Função nova nasce chamável por todos
-- (PUBLIC); tira-se isso, e da aplicação pelo nome, para ficar escrito.
REVOKE ALL ON FUNCTION "public"."plataforma_empresas"() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."plataforma_auditoria"(timestamptz, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."plataforma_empresas"() FROM brigada_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."plataforma_auditoria"(timestamptz, integer) FROM brigada_app;
