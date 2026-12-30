"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import type { PessoaNaLista } from "@/modulos/organizacoes/lista-de-pessoas";
import { abrirFicha, type RespostaDaFicha } from "@/modulos/organograma/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Dialogo } from "@/ui/dialogo";
import { BlocosDaFicha } from "./ficha-da-pessoa";
import {
  dataCurta,
  fraseDaSituacao,
  nomeDoLugar,
  SituacaoDaPessoa,
  semCargo,
  TreinamentoDaPessoa,
} from "./situacoes";

// A pessoa em janela, por cima da lista.
//
// AS REGRAS DO FREIO DAS FICHAS (Sentinela, T-131c). Abrir a ficha de outra
// pessoa conta num limite e fica na auditoria, então a tela não pode pedir a
// ficha sozinha:
// 1. quem lê a ficha é ESTA janela, pela ação `abrirFicha`, depois de montada
//    no navegador. A página de /pessoas nunca lê a ficha a partir do endereço;
// 2. um pedido por abertura: enquanto a janela está na mesma pessoa, não pede
//    de novo, nem quando a lista é relida depois de uma ação;
// 3. a ficha mora só no estado desta janela. Fechou, o componente sai da tela
//    e a ficha some: nada de mapa, `localStorage` ou `sessionStorage`;
// 4. não há seta para a pessoa seguinte nem pedido por antecipação;
// 5. a recusa do limite e a de "não existe" aparecem aqui dentro, com a mesma
//    frase para qualquer pessoa.

type Pedido =
  | { estado: "esperando" }
  | { estado: "chegou"; resposta: RespostaDaFicha }
  /** Erro de rede ou do servidor: dá para tentar de novo, com um clique. */
  | { estado: "falhou" };

// O pedido que está a caminho. A janela pode ser montada duas vezes seguidas
// para a mesma pessoa (ao abrir pelo link, o `LimparAoSair` da página refaz a
// tela, e em desenvolvimento o React repete os efeitos): as duas usam o mesmo
// pedido, e o limite conta uma abertura só. Não é um guarda-fichas: some
// assim que a resposta chega, e nada da ficha fica aqui depois.
let aCaminho: { id: string; pedido: Promise<RespostaDaFicha> } | null = null;

function pedirFicha(id: string) {
  if (aCaminho?.id === id) return aCaminho.pedido;
  const pedido = abrirFicha(id).finally(() => {
    if (aCaminho?.pedido === pedido) aCaminho = null;
  });
  aCaminho = { id, pedido };
  return pedido;
}

const NAO_ENCONTRADA =
  "Esta pessoa não existe mais ou você não tem acesso à ficha dela.";

function Dado({ nome, children }: { nome: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-leitura text-apoio">{nome}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  );
}

/** O que a própria lista já trouxe: aparece na hora, sem pedir nada. */
function DadosDaLista({ pessoa }: { pessoa: PessoaNaLista }) {
  const porCargo = [...new Set(pessoa.cargos.map((c) => c.nome))].map(
    (nome) => {
      const dele = pessoa.cargos.filter((c) => c.nome === nome);
      return {
        nome,
        lugares: dele.some((c) => c.lugar.tipo === "empresa")
          ? ["Empresa inteira"]
          : dele.map(nomeDoLugar),
      };
    },
  );
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {pessoa.email && <Dado nome="E-mail">{pessoa.email}</Dado>}
      {pessoa.cpf && <Dado nome="CPF">{pessoa.cpf}</Dado>}
      <Dado nome="Situação">{fraseDaSituacao(pessoa)}</Dado>
      {pessoa.treinamento && (
        <Dado nome="Treinamento">
          <span className="flex flex-wrap items-center gap-2">
            <TreinamentoDaPessoa treinamento={pessoa.treinamento} />
            {pessoa.treinamento.venceEm &&
              `vence em ${dataCurta(pessoa.treinamento.venceEm)}`}
          </span>
        </Dado>
      )}
      {/* Com a ficha, os cargos vêm no bloco dela, com link. Sem ficha, é
          aqui que se lê inteiro o que a coluna da lista cortou. */}
      {!pessoa.temFicha && (
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-leitura text-apoio">Cargo</dt>
          {semCargo(pessoa) && <dd>Sem cargo</dd>}
          {porCargo.map((c) => (
            <dd key={c.nome} className="wrap-anywhere">
              {c.nome}
              <span className="block text-apoio">{c.lugares.join(", ")}</span>
            </dd>
          ))}
        </div>
      )}
    </dl>
  );
}

function Esperando() {
  return (
    <div aria-busy="true" className="grid animate-pulse grid-cols-1 gap-3">
      <span className="sr-only">Carregando a ficha</span>
      <div className="h-5 w-32 rounded bg-borda" />
      <div className="h-24 rounded-cartao bg-recuado" />
      <div className="h-5 w-40 rounded bg-borda" />
      <div className="h-16 rounded-cartao bg-recuado" />
    </div>
  );
}

export function JanelaDaPessoa({
  id,
  pessoa,
  aoFechar,
  devolverFocoA,
  acoes,
  pedir,
  cargosSemLink,
}: {
  /** O id do membro: vem do endereço ou do clique na linha. */
  id: string;
  /**
   * A linha da lista, quando a pessoa está na página que se vê. Pelo link, a
   * pessoa pode estar em outra página ou fora dos filtros: aí só há a ficha.
   */
  pessoa?: PessoaNaLista;
  aoFechar: () => void;
  devolverFocoA?: HTMLElement | null;
  /** Os botões do rodapé além de "Fechar" (mudar cargo, por exemplo). */
  acoes?: ReactNode;
  /**
   * Outro jeito de pedir a ficha, no lugar de `abrirFicha(id)`: o Perfil pede
   * a da própria pessoa por uma ação que não recebe id nenhum.
   */
  pedir?: () => Promise<RespostaDaFicha>;
  /** Os cargos sem link para a lista: para quem não abre Pessoas. */
  cargosSemLink?: boolean;
}) {
  // A lista diz quando a ficha não abre para quem olha (convite, ou pessoa que
  // quem pede não vê na brigada): aí não se pede, para não gastar o limite com
  // uma recusa certa. Sem a linha, só perguntando.
  const temFicha = pessoa ? pessoa.temFicha : true;
  const [pedido, setPedido] = useState<Pedido>({ estado: "esperando" });
  const [tentativa, setTentativa] = useState(0);
  // Quem já foi pedido. É o que segura o segundo pedido: o React roda o efeito
  // duas vezes em desenvolvimento, e a lista relida redesenha esta janela.
  const pedida = useRef<string | null>(null);

  useEffect(() => {
    if (!temFicha) return;
    const chave = `${id}/${tentativa}`;
    if (pedida.current === chave) return;
    pedida.current = chave;
    setPedido({ estado: "esperando" });
    // A resposta só vale se a janela ainda está nesta pessoa.
    const vale = () => pedida.current === chave;
    (pedir ? pedir() : pedirFicha(id)).then(
      (resposta) => vale() && setPedido({ estado: "chegou", resposta }),
      () => vale() && setPedido({ estado: "falhou" }),
    );
    // `pedir` pode ser função nova a cada desenho: a trava acima (`pedida`)
    // é que impede um segundo pedido.
  }, [id, temFicha, tentativa, pedir]);

  const resposta = pedido.estado === "chegou" ? pedido.resposta : null;
  const ficha = resposta?.ok ? resposta.ficha : null;
  const nome = pessoa?.nome ?? ficha?.pessoa.nome ?? "Pessoa";

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      devolverFocoA={devolverFocoA}
      largura="detalhe"
      titulo={nome}
      apoio={pessoa && <SituacaoDaPessoa pessoa={pessoa} />}
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar}>
            Fechar
          </Botao>
          {acoes}
        </>
      }
    >
      <div data-ficha className="grid grid-cols-1 gap-4">
        {pessoa && <DadosDaLista pessoa={pessoa} />}
        {/* Sem a linha da lista, o e-mail só vem pela ficha. */}
        {!pessoa && ficha?.pessoa.email && (
          <dl>
            <Dado nome="E-mail">{ficha.pessoa.email}</Dado>
          </dl>
        )}
        {ficha?.pessoa.euMesmo && (
          <p className="text-apoio">Esta é a sua ficha.</p>
        )}

        {temFicha && pedido.estado === "esperando" && <Esperando />}
        {temFicha && pedido.estado === "falhou" && (
          <div className="grid grid-cols-1 justify-items-start gap-2">
            <AvisoDeErro mensagem="A ficha não carregou. Confira a conexão e tente de novo." />
            {/* Um clique, um pedido: tentar de novo é gesto da pessoa. */}
            <Botao
              variante="secundario"
              onClick={() => setTentativa((t) => t + 1)}
            >
              Tentar de novo
            </Botao>
          </div>
        )}
        {/* A recusa do limite: a frase vem pronta do servidor, com a espera,
            e é a mesma para qualquer pessoa. */}
        {resposta && !resposta.ok && (
          <AvisoDeErro mensagem={resposta.mensagem} />
        )}
        {resposta?.ok && !resposta.ficha && (
          <p className="text-apoio">{NAO_ENCONTRADA}</p>
        )}
        {ficha && <BlocosDaFicha ficha={ficha} cargosSemLink={cargosSemLink} />}
      </div>
    </Dialogo>
  );
}
