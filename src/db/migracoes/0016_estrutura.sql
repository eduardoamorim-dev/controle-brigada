CREATE TABLE "local" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"edificacao_id" uuid NOT NULL,
	"pai_id" uuid,
	"nome" text NOT NULL,
	"tipo" text NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"arquivado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "local_org_edificacao_id_uq" UNIQUE("organizacao_id","edificacao_id","id"),
	CONSTRAINT "local_tipo_ck" CHECK ("local"."tipo" IN ('pavimento', 'setor', 'area')),
	CONSTRAINT "local_pai_ck" CHECK ("local"."pai_id" <> "local"."id")
);
--> statement-breakpoint
ALTER TABLE "edificacao" ADD COLUMN "ordem" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "edificacao" ADD COLUMN "arquivado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "unidade" ADD COLUMN "ordem" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "unidade" ADD COLUMN "arquivado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "local" ADD CONSTRAINT "local_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local" ADD CONSTRAINT "local_edificacao_fk" FOREIGN KEY ("organizacao_id","edificacao_id") REFERENCES "public"."edificacao"("organizacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "local" ADD CONSTRAINT "local_pai_fk" FOREIGN KEY ("organizacao_id","edificacao_id","pai_id") REFERENCES "public"."local"("organizacao_id","edificacao_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "local_edificacao_idx" ON "local" USING btree ("organizacao_id","edificacao_id");
--> statement-breakpoint

-- Isolamento por empresa, como nas outras tabelas (0001).
ALTER TABLE "local" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "local" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY da_empresa ON "local"
  USING (organizacao_id = app_organizacao_id())
  WITH CHECK (organizacao_id = app_organizacao_id());
--> statement-breakpoint

-- A árvore não tem ciclo nem passa de 5 níveis. O código confere antes, com
-- mensagem para a tela; isto é a garantia. A trava por edificação é para duas
-- mudanças cruzadas (A dentro de B e B dentro de A) não passarem juntas.
CREATE FUNCTION local_conferir_arvore() RETURNS trigger
  LANGUAGE plpgsql
AS $$
DECLARE
  acima integer;
  ciclo boolean;
  abaixo integer;
BEGIN
  IF NEW.pai_id IS NULL AND TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('arvore:' || NEW.edificacao_id::text, 0));

  -- O nível limita a busca: com um ciclo já gravado, ela não giraria para sempre.
  WITH RECURSIVE pais AS (
    SELECT l.id, l.pai_id, 1 AS nivel FROM "local" l WHERE l.id = NEW.pai_id
    UNION ALL
    SELECT l.id, l.pai_id, p.nivel + 1
      FROM "local" l JOIN pais p ON l.id = p.pai_id
     WHERE p.nivel < 10
  )
  SELECT count(*), coalesce(bool_or(id = NEW.id), false) INTO acima, ciclo FROM pais;

  WITH RECURSIVE filhos AS (
    SELECT l.id, 1 AS nivel FROM "local" l WHERE l.pai_id = NEW.id
    UNION ALL
    SELECT l.id, f.nivel + 1
      FROM "local" l JOIN filhos f ON l.pai_id = f.id
     WHERE f.nivel < 10
  )
  SELECT coalesce(max(nivel), 0) INTO abaixo FROM filhos;

  IF ciclo THEN
    RAISE EXCEPTION 'ciclo na arvore de locais'
      USING ERRCODE = '23514', CONSTRAINT = 'local_arvore_ck';
  END IF;
  IF acima + 1 + abaixo > 5 THEN
    RAISE EXCEPTION 'arvore de locais funda demais'
      USING ERRCODE = '23514', CONSTRAINT = 'local_profundidade_ck';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER local_arvore
  BEFORE INSERT OR UPDATE OF pai_id ON "local"
  FOR EACH ROW EXECUTE FUNCTION local_conferir_arvore();
--> statement-breakpoint

-- Nada da estrutura se apaga pela aplicação: arquiva-se. Apagar a empresa
-- inteira continua levando tudo junto.
REVOKE DELETE, TRUNCATE ON unidade, edificacao, "local" FROM brigada_app;
