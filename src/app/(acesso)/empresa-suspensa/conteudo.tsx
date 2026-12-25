import { redirect } from "next/navigation";
import { exigirUsuario } from "@/modulos/identidade/sessao";
import { acessoAEmpresa } from "@/modulos/organizacoes/servico";
import { chaveLocalDe } from "@/modulos/rondas/pacote";
import { Cabecalho } from "../cabecalho";
import { BotaoSair } from "../comecar/sair";
import { Guardadas } from "./guardadas";
import { textoDaSuspensao } from "./texto";

/**
 * NÃO use exigirContexto aqui: numa empresa suspensa ele manda para esta
 * mesma tela. Quem não está suspenso sai dela.
 */
export async function Conteudo() {
  const usuario = await exigirUsuario();
  const acesso = await acessoAEmpresa(usuario.id);
  if (acesso.situacao === "ativa") redirect("/painel");
  if (acesso.situacao === "sem_empresa") redirect("/comecar");

  // A mesma chave que a área logada dá ao aparelho: só conta o que é desta
  // conta, nesta empresa. A chave só usa estes dois ids.
  const chaveLocal = chaveLocalDe({
    organizacaoId: acesso.empresa.id,
    usuarioId: usuario.id,
  } as Parameters<typeof chaveLocalDe>[0]);

  return (
    <>
      <Cabecalho
        titulo="Acesso suspenso"
        texto={textoDaSuspensao({
          empresa: acesso.empresa.nome,
          ehMaster: acesso.ehMaster,
        })}
      />
      <Guardadas chaveLocal={chaveLocal} />
      <BotaoSair />
    </>
  );
}
