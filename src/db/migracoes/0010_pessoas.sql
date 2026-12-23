CREATE TABLE "convite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizacao_id" uuid NOT NULL,
	"email" text NOT NULL,
	"nome" text NOT NULL,
	"cargo_id" uuid,
	"token_hash" text NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"criado_por" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "convite_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "tipo_conta" text DEFAULT 'email' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "senha_provisoria_ate" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "membro" ADD COLUMN "situacao" text DEFAULT 'ativo' NOT NULL;--> statement-breakpoint
ALTER TABLE "membro" ADD COLUMN "nome" text;--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_criado_por_user_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "convite" ADD CONSTRAINT "convite_cargo_fk" FOREIGN KEY ("organizacao_id","cargo_id") REFERENCES "public"."cargo"("organizacao_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "convite_org_email_uq" ON "convite" USING btree ("organizacao_id","email");--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_tipo_conta_ck" CHECK ("user"."tipo_conta" IN ('email', 'cpf'));--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_conta_cpf_ck" CHECK ("user"."tipo_conta" <> 'cpf' OR ("user"."username" IS NOT NULL AND "user"."email" LIKE '%@interno.invalid' AND NOT "user"."email_verified"));--> statement-breakpoint
ALTER TABLE "membro" ADD CONSTRAINT "membro_situacao_ck" CHECK ("membro"."situacao" IN ('convidado', 'ativo', 'suspenso'));