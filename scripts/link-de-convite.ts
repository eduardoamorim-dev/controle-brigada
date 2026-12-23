// Imprime o link de um convite pendente, para testar em desenvolvimento sem
// enviar e-mail. Uso: pnpm link:convite pessoa@exemplo.test
// O link que já tinha sido enviado deixa de valer.
import { acharConvite } from "./achar-convite";
import { motivoParaRecusar, motivoParaRecusarODono } from "./travas-do-link";

async function principal(): Promise<number> {
  const argumentos = process.argv.slice(2);
  const dono = process.env.DATABASE_URL_MIGRACAO;
  const motivo =
    motivoParaRecusar(process.env, argumentos, "link:convite") ??
    motivoParaRecusarODono(dono);
  if (motivo || !dono) {
    console.error(`Recusado: ${motivo}`);
    return 1;
  }

  const email = argumentos[0].trim().toLowerCase();
  const achado = await acharConvite(dono, email);
  // Só agora, para uma recusa não depender do banco.
  const { lerConvite, linkParaConvite } = await import(
    "../src/modulos/organizacoes/convites"
  );
  const link =
    achado && (await linkParaConvite(achado.organizacao_id, achado.id));
  // Confere o link antes de mostrar: convite de quem perdeu o cargo não vale.
  const vale = link && (await lerConvite(link.split("#")[1]));
  if (!vale) {
    console.error("Não há convite pendente para esse e-mail.");
    return 1;
  }
  console.log(link);
  return 0;
}

principal().then(
  (codigo) => process.exit(codigo),
  (erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : "erro desconhecido");
    process.exit(1);
  },
);
