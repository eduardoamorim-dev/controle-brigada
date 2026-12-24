CREATE TABLE "ata" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"numero" integer,
	"data" date NOT NULL,
	"titulo" text NOT NULL,
	"texto" text NOT NULL,
	"unidade_id" uuid,
	"edificacao_id" uuid,
	"situacao" text DEFAULT 'rascunho' NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"versao_do_texto" integer DEFAULT 0 NOT NULL,
	"publicada_em" timestamp with time zone,
	"cancelada_em" timestamp with time zone,
	"criado_por" text NOT NULL,
	"chave" uuid NOT NULL,
	"envio" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ata_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "ata_chave_uq" UNIQUE("organizacao_id","chave"),
	CONSTRAINT "ata_numero_uq" UNIQUE("organizacao_id","numero"),
	CONSTRAINT "ata_titulo_ck" CHECK (char_length("ata"."titulo") <= 120),
	CONSTRAINT "ata_texto_ck" CHECK (char_length("ata"."texto") <= 20000),
	CONSTRAINT "ata_alcance_ck" CHECK ("ata"."edificacao_id" IS NULL OR "ata"."unidade_id" IS NOT NULL),
	CONSTRAINT "ata_situacao_ck" CHECK ("ata"."situacao" IN ('rascunho', 'publicada', 'cancelada')),
	CONSTRAINT "ata_numero_ck" CHECK (CASE WHEN "ata"."situacao" = 'rascunho'
            THEN "ata"."numero" IS NULL AND "ata"."versao_do_texto" = 0
            ELSE "ata"."numero" IS NOT NULL AND "ata"."numero" > 0 AND "ata"."versao_do_texto" > 0
          END)
);
--> statement-breakpoint
CREATE TABLE "ata_assinatura" (
	"organizacao_id" uuid NOT NULL,
	"ata_id" uuid NOT NULL,
	"membro_id" uuid,
	"nome" text NOT NULL,
	"versao_do_texto" integer NOT NULL,
	"assinado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ata_assinatura_uq" UNIQUE("organizacao_id","ata_id","membro_id","versao_do_texto")
);
--> statement-breakpoint
CREATE TABLE "ata_deliberacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"ata_id" uuid NOT NULL,
	"ordem" integer NOT NULL,
	"texto" text NOT NULL,
	"responsavel_id" uuid,
	"prazo" date NOT NULL,
	"situacao" text DEFAULT 'aberta' NOT NULL,
	"concluida_em" timestamp with time zone,
	"concluida_por" text,
	CONSTRAINT "ata_deliberacao_org_id_uq" UNIQUE("organizacao_id","id"),
	CONSTRAINT "ata_deliberacao_texto_ck" CHECK (char_length("ata_deliberacao"."texto") <= 1000),
	CONSTRAINT "ata_deliberacao_situacao_ck" CHECK ("ata_deliberacao"."situacao" IN ('aberta', 'concluida'))
);
--> statement-breakpoint
CREATE TABLE "ata_participante" (
	"organizacao_id" uuid NOT NULL,
	"ata_id" uuid NOT NULL,
	"membro_id" uuid NOT NULL,
	CONSTRAINT "ata_participante_uq" UNIQUE("organizacao_id","ata_id","membro_id")
);
--> statement-breakpoint
CREATE TABLE "ata_versao" (
	"organizacao_id" uuid NOT NULL,
	"ata_id" uuid NOT NULL,
	"versao" integer NOT NULL,
	"titulo" text NOT NULL,
	"texto" text NOT NULL,
	"criado_por" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ata_versao_uq" UNIQUE("organizacao_id","ata_id","versao"),
	CONSTRAINT "ata_versao_titulo_ck" CHECK (char_length("ata_versao"."titulo") <= 120),
	CONSTRAINT "ata_versao_texto_ck" CHECK (char_length("ata_versao"."texto") <= 20000)
);
--> statement-breakpoint
ALTER TABLE "ata" ADD CONSTRAINT "ata_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata" ADD CONSTRAINT "ata_unidade_fk" FOREIGN KEY ("organizacao_id","unidade_id") REFERENCES "public"."unidade"("organizacao_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata" ADD CONSTRAINT "ata_edificacao_fk" FOREIGN KEY ("organizacao_id","unidade_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","unidade_id","id") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "ata_assinatura" ADD CONSTRAINT "ata_assinatura_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_assinatura" ADD CONSTRAINT "ata_assinatura_participante_fk" FOREIGN KEY ("organizacao_id","ata_id","membro_id") REFERENCES "public"."ata_participante"("organizacao_id","ata_id","membro_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_assinatura" ADD CONSTRAINT "ata_assinatura_membro_fk" FOREIGN KEY ("organizacao_id","membro_id") REFERENCES "public"."membro"("organizacao_id","id") ON DELETE set null ("membro_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_assinatura" ADD CONSTRAINT "ata_assinatura_versao_fk" FOREIGN KEY ("organizacao_id","ata_id","versao_do_texto") REFERENCES "public"."ata_versao"("organizacao_id","ata_id","versao") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_deliberacao" ADD CONSTRAINT "ata_deliberacao_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_deliberacao" ADD CONSTRAINT "ata_deliberacao_ata_fk" FOREIGN KEY ("organizacao_id","ata_id") REFERENCES "public"."ata"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_deliberacao" ADD CONSTRAINT "ata_deliberacao_responsavel_fk" FOREIGN KEY ("organizacao_id","responsavel_id") REFERENCES "public"."membro"("organizacao_id","id") ON DELETE set null ("responsavel_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_participante" ADD CONSTRAINT "ata_participante_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_participante" ADD CONSTRAINT "ata_participante_ata_fk" FOREIGN KEY ("organizacao_id","ata_id") REFERENCES "public"."ata"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_participante" ADD CONSTRAINT "ata_participante_membro_fk" FOREIGN KEY ("organizacao_id","membro_id") REFERENCES "public"."membro"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_versao" ADD CONSTRAINT "ata_versao_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ata_versao" ADD CONSTRAINT "ata_versao_ata_fk" FOREIGN KEY ("organizacao_id","ata_id") REFERENCES "public"."ata"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ata_data_idx" ON "ata" USING btree ("organizacao_id","data","id");--> statement-breakpoint
CREATE INDEX "ata_criado_em_idx" ON "ata" USING btree ("organizacao_id","criado_em");--> statement-breakpoint
CREATE INDEX "ata_assinatura_membro_idx" ON "ata_assinatura" USING btree ("organizacao_id","membro_id","ata_id");--> statement-breakpoint
CREATE INDEX "ata_deliberacao_ata_idx" ON "ata_deliberacao" USING btree ("organizacao_id","ata_id","ordem");--> statement-breakpoint
CREATE INDEX "ata_deliberacao_responsavel_idx" ON "ata_deliberacao" USING btree ("organizacao_id","responsavel_id","ata_id");--> statement-breakpoint
CREATE INDEX "ata_participante_membro_idx" ON "ata_participante" USING btree ("organizacao_id","membro_id","ata_id");--> statement-breakpointALTER TABLE "ata" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ata" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "ata"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "ata_participante" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ata_participante" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "ata_participante"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "ata_deliberacao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ata_deliberacao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "ata_deliberacao"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "ata_versao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ata_versao" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "ata_versao"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
ALTER TABLE "ata_assinatura" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ata_assinatura" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "ata_assinatura"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint
-- Ata publicada não se apaga, cancela-se: só o rascunho sai. As regras de
-- baixo se somam à da empresa (RESTRICTIVE): a linha precisa passar nas duas.
CREATE POLICY so_rascunho ON "ata" AS RESTRICTIVE FOR DELETE
  USING (situacao = 'rascunho');
--> statement-breakpoint
-- Deliberação trava na publicação: só se troca a lista inteira no rascunho.
CREATE POLICY so_de_rascunho ON "ata_deliberacao" AS RESTRICTIVE FOR DELETE
  USING (EXISTS (
    SELECT 1 FROM ata a
     WHERE a.id = ata_deliberacao.ata_id AND a.situacao = 'rascunho'
  ));
--> statement-breakpoint
-- Assinatura nasce sempre com dono: quem assina é um membro, e a chave
-- estrangeira confere que ele está na lista. Sem dono ela só fica quando a
-- conta da pessoa é apagada (o "set null" da chave não passa por estas
-- regras). Sem isto, a linha sem dono entraria com qualquer nome.
CREATE POLICY so_com_dono ON "ata_assinatura" AS RESTRICTIVE FOR INSERT
  WITH CHECK (membro_id IS NOT NULL);
--> statement-breakpoint
-- O texto publicado e a assinatura só se acrescentam: nada do que foi assinado
-- se reescreve, e "assinei" não se desfaz.
REVOKE UPDATE, DELETE, TRUNCATE ON ata_versao, ata_assinatura FROM brigada_app;
--> statement-breakpoint
REVOKE TRUNCATE ON ata, ata_participante, ata_deliberacao FROM brigada_app;
