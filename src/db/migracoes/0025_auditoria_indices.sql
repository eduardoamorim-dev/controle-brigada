DROP INDEX "auditoria_org_data_idx";--> statement-breakpoint
CREATE INDEX "auditoria_org_autor_idx" ON "auditoria" USING btree ("organizacao_id","ator_usuario_id","criado_em","id");--> statement-breakpoint
CREATE INDEX "auditoria_org_alvo_idx" ON "auditoria" USING btree ("organizacao_id","alvo_id","criado_em");--> statement-breakpoint
CREATE INDEX "auditoria_org_data_idx" ON "auditoria" USING btree ("organizacao_id","criado_em","id");