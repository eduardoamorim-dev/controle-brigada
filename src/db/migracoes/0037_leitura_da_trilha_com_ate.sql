-- A lista do dono em auditoria:plataforma enchia com as próprias leituras:
-- cada leitura da trilha e cada listagem de empresas grava uma linha, e
-- depois de 200 delas um ato de verdade (criar uma conta, por exemplo) saía
-- da tela, sem jeito de voltar atrás. A leitura ganha duas coisas: um "até",
-- para andar para trás, e um argumento que decide se as linhas de leitura e
-- de listagem aparecem. As linhas continuam sendo GRAVADAS como antes; só a
-- leitura muda. Nada aqui dá direito novo ao papel da aplicação.
--
-- Mudou o que a função recebe e devolve, e função não troca de assinatura:
-- sai a da 0036 e entra a nova.
DROP FUNCTION "public"."plataforma_auditoria"(timestamptz, integer, boolean);--> statement-breakpoint

-- A auditoria sem empresa, mais nova primeiro, na mesma divisão da 0036:
-- "do_dono" verdadeiro são só as linhas que o dono gravou; falso, todas as
-- outras. Cada chamada devolve no máximo 200.
--
-- "ate" e "ate_id" são a marca de onde continuar: saem só as linhas ANTES
-- dela, na ordem (criado_em, id). Com "ate" e sem "ate_id", é "antes deste
-- instante". A marca leva o id porque várias linhas têm o mesmo instante (as
-- de uma transação só), e cortar só pelo instante pularia linhas. "id" sai
-- na resposta para o comando montar a marca. Linha com data no futuro (de
-- antes do gatilho, ou posta pelo dono) continua não saindo.
--
-- "com_leituras" falso deixa de FORA as linhas plataforma.auditoria_lida e
-- plataforma.empresas_listadas, e SÓ na lista do dono: só os comandos do
-- dono gravam essas ações. Na outra lista quem escolhe o nome da ação é a
-- aplicação, e esconder por nome deixaria que ela escondesse as próprias
-- linhas. Ali aparece tudo.
--
-- Colunas escritas uma a uma, caminho de busca fixo, nomes com esquema, e os
-- direitos de quem chama: como na 0035 e na 0036.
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
    "gravado_por" text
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
      a."gravado_por"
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
