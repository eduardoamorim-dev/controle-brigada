import {
  unstable_isUnrecognizedActionError,
  unstable_rethrow,
} from "next/navigation";
import { useEffect, useRef } from "react";
import type { EstadoDoFormulario } from "@/modulos/identidade/acoes";

const SEM_REDE =
  "Não deu para falar com o sistema. Confira a internet e tente de novo.";
const SISTEMA_ATUALIZADO = "O sistema foi atualizado. Recarregue a página.";
const FALHOU = "Não deu certo agora. Tente de novo em instantes.";

/**
 * O pedido saiu e a resposta não veio: não dá para afirmar que não gravou.
 */
export const ficouSemResposta = (erro: string | undefined) =>
  erro === SEM_REDE || erro === FALHOU;

function mensagemDaFalha(erro: unknown) {
  // A página é de uma versão antiga, e a ação dela já não existe no servidor.
  if (unstable_isUnrecognizedActionError(erro)) return SISTEMA_ATUALIZADO;
  // Pedido que não chegou ao servidor: o `fetch` falha com TypeError.
  if (erro instanceof TypeError || !navigator.onLine) return SEM_REDE;
  return FALHOU;
}

/**
 * Sem rede, a ação lança e a tela de erro tomaria o lugar do formulário, sem o
 * token, que só existe na memória, ou do que a pessoa digitou. Aqui a falha
 * vira uma mensagem.
 */
export async function semCair<E extends EstadoDoFormulario>(
  acao: () => Promise<E>,
  valores?: EstadoDoFormulario["valores"],
): Promise<E> {
  try {
    const resposta = await acao();
    // Quem grava pode receber a recusa de empresa suspensa num "campo" que
    // tela nenhuma tem: sobe para o erro geral, que todas mostram.
    const suspensa = resposta?.campos?.empresa_suspensa;
    return suspensa ? { ...resposta, erro: suspensa } : resposta;
  } catch (erro) {
    // O redirect do sucesso também chega como erro: esse segue adiante.
    unstable_rethrow(erro);
    return { erro: mensagemDaFalha(erro), valores } as E;
  }
}

type Acao = (
  anterior: EstadoDoFormulario,
  formulario: FormData,
) => Promise<EstadoDoFormulario>;

/**
 * A ação de um formulário, sem cair. `mantidos` são os campos que continuam
 * preenchidos depois da falha; senha nunca entra aqui.
 *
 * No servidor devolve a própria ação: assim o HTML já sai com um POST que
 * funciona antes de o JavaScript carregar, ou sem ele.
 */
export function acaoSemCair(acao: Acao, ...mantidos: string[]): Acao {
  if (typeof window === "undefined") return acao;
  return (anterior, formulario) => {
    const valores = Object.fromEntries(
      mantidos.map((nome) => [nome, String(formulario.get(nome) ?? "")]),
    );
    return semCair(() => acao(anterior, formulario), valores);
  };
}

/**
 * O botão desabilita durante o envio e o foco se perde. Na volta, ele vai para
 * o aviso de sucesso; com erro, para o campo recusado, o primeiro campo vazio
 * ou o botão de enviar, nessa ordem.
 */
export function useFocoNoRetorno(estado: EstadoDoFormulario) {
  const formulario = useRef<HTMLFormElement>(null);
  const aviso = useRef<HTMLOutputElement>(null);

  // `estado` é um objeto novo a cada resposta, mesmo com o texto repetido.
  useEffect(() => {
    if (estado.aviso) {
      aviso.current?.focus();
      return;
    }
    if (!estado.erro && !estado.campos) return;
    const campos = [...(formulario.current?.querySelectorAll("input") ?? [])];
    const alvo =
      campos.find((c) => c.getAttribute("aria-invalid") === "true") ??
      campos.find((c) => c.type !== "hidden" && !c.value) ??
      formulario.current?.querySelector<HTMLElement>("[type=submit]");
    alvo?.focus();
  }, [estado]);

  return { formulario, aviso };
}
