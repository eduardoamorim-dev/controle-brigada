// Uma linha de alerta, na lista de Alertas e no resumo do Painel: o título é o
// link, embaixo o que é e onde fica, e a etiqueta diz o tempo.

import {
  CalendarClock,
  CalendarX,
  CircleAlert,
  FileX,
  MessageCircleQuestionMark,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { LinhaDeAlerta } from "@/modulos/alertas/consulta";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import { DO_PRAZO, diasEntre } from "@/modulos/equipamentos/regras";
import { enderecoDaFicha } from "@/modulos/predios/endereco";
import {
  CHAVES_DAS_VISTORIAS,
  nomeDoDocumento,
  type TipoDeVistoria,
} from "@/modulos/regularizacao/regras";
import { enderecoDeNc } from "@/modulos/rondas/endereco-de-nc";
import { Etiqueta } from "@/ui/etiqueta";
import { EtiquetaDePrazo } from "../equipamentos/etiqueta-de-prazo";
import { dataPorExtenso, textoDoPrazo } from "../equipamentos/textos";
import { conta, nomeDoTipo } from "../painel/textos";

const dias = (n: number) => conta(n, "dia", "dias");

const onde = (e: LinhaDeAlerta["endereco"]) =>
  e ? [e.edificacao, ...e.caminho].join(" › ") : "";

// A turma pode ser da unidade toda: aí o prédio vem vazio.
const ondeFoiATurma = (e: LinhaDeAlerta["endereco"]) =>
  e ? [e.unidade, e.edificacao].filter(Boolean).join(" › ") : "";

const quando = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

// O equipamento abre em janela, por cima da lista.
const ficha = (a: { equipamentoId: string }) =>
  enderecoDaLista({ item: a.equipamentoId });

type Partes = {
  titulo: string;
  /** Sem endereço: o título é só texto. */
  href?: string;
  textos: string[];
  etiquetas: ReactNode[];
  lugar?: string;
};

/** O que uma linha diz: o Início usa as mesmas partes, em linha mais curta. */
export function partesDaLinha(
  a: LinhaDeAlerta,
  hoje: string,
): Partes & { lugar: string } {
  const p = partes(a, hoje);
  return { ...p, lugar: p.lugar ?? onde(a.endereco) };
}

function partes(a: LinhaDeAlerta, hoje: string): Partes {
  switch (a.linha) {
    case "treinamento": {
      const situacao = a.vencido ? "vencido" : "breve";
      return {
        // O servidor só manda certificado de quem a pessoa vê.
        titulo: a.pessoa ?? "Pessoa da brigada",
        // Sem a turma (a pessoa não pode abri-la), o título não é link.
        href: a.treinamentoId ? `/treinamentos/${a.treinamentoId}` : undefined,
        textos: [a.curso],
        lugar: ondeFoiATurma(a.endereco),
        etiquetas: [
          <span key="t" className="flex flex-wrap items-center gap-2">
            <EtiquetaDePrazo situacao={situacao}>
              {textoDoPrazo(situacao, diasEntre(hoje, a.venceEm))}
            </EtiquetaDePrazo>
            <span className="text-corpo">Certificado</span>
          </span>,
        ],
      };
    }
    case "documento": {
      const situacao = a.vencido ? "vencido" : "breve";
      return {
        titulo: nomeDoDocumento({ tipo: a.documento, numero: a.numero }),
        // A lista do prédio: o documento não tem página só dele.
        href: enderecoDaFicha(a.edificacaoId, { aba: "documentos" }),
        textos: [],
        // O documento é do prédio inteiro: unidade e prédio, sem caminho.
        lugar: ondeFoiATurma(a.endereco),
        etiquetas: [
          <span key="d" className="flex flex-wrap items-center gap-2">
            <EtiquetaDePrazo situacao={situacao}>
              {textoDoPrazo(situacao, diasEntre(hoje, a.venceEm))}
            </EtiquetaDePrazo>
            <span className="text-corpo">Documento</span>
          </span>,
        ],
      };
    }
    case "exigencia": {
      const situacao = a.vencida ? "vencido" : "breve";
      return {
        // O texto é o que distingue uma exigência da outra.
        titulo: a.texto,
        // A aba do prédio onde está a exigência.
        href: enderecoDaFicha(a.edificacaoId, { aba: "exigencias" }),
        textos: [],
        lugar: ondeFoiATurma(a.endereco),
        etiquetas: [
          <span key="e" className="flex flex-wrap items-center gap-2">
            <EtiquetaDePrazo situacao={situacao}>
              {textoDoPrazo(situacao, diasEntre(hoje, a.prazo))}
            </EtiquetaDePrazo>
            <span className="text-corpo">Exigência dos bombeiros</span>
          </span>,
        ],
      };
    }
    case "vistoria": {
      const tipo = CHAVES_DAS_VISTORIAS[a.tipo as TipoDeVistoria];
      const falta = diasEntre(hoje, a.data);
      return {
        titulo: `Vistoria: ${tipo.toLocaleLowerCase("pt-BR")}`,
        // A aba do prédio onde está a vistoria.
        href: enderecoDaFicha(a.edificacaoId, { aba: "vistorias" }),
        textos: [`Marcada para ${dataPorExtenso(a.data)}`],
        lugar: ondeFoiATurma(a.endereco),
        // Vistoria não vence: o que atrasa é anotar o resultado dela.
        etiquetas: [
          <span key="v" className="flex flex-wrap items-center gap-2">
            {a.atrasada ? (
              <Etiqueta tom="critica" icone={CalendarX}>
                {`Sem resultado há ${dias(diasEntre(a.data, hoje))}`}
              </Etiqueta>
            ) : (
              <Etiqueta tom="atencao" icone={CalendarClock}>
                {falta === 0 ? "É hoje" : `Em ${dias(falta)}`}
              </Etiqueta>
            )}
            <span className="text-corpo">Vistoria</span>
          </span>,
        ],
      };
    }
    case "sem_documento":
      return {
        titulo: "Sem AVCB ou CLCB",
        // A ficha do prédio, com o botão de registrar.
        href: enderecoDaFicha(a.edificacaoId),
        textos: a.processoEmAndamento ? ["Processo em andamento"] : [],
        lugar: ondeFoiATurma(a.endereco),
        // Não há data: o documento nem foi registrado.
        etiquetas: [
          <span key="s" className="flex flex-wrap items-center gap-2">
            <Etiqueta tom="critica" icone={FileX}>
              Falta
            </Etiqueta>
            <span className="text-corpo">Documento</span>
          </span>,
        ],
      };
    case "prazo": {
      const prazos = [
        a.vencido && {
          situacao: "vencido" as const,
          texto: textoDoPrazo("vencido", diasEntre(hoje, a.vencido.venceEm)),
          nome: DO_PRAZO[a.vencido.prazo].nome,
        },
        a.breve && {
          situacao: "breve" as const,
          texto: textoDoPrazo("breve", diasEntre(hoje, a.breve.venceEm)),
          nome: DO_PRAZO[a.breve.prazo].nome,
        },
        ...a.semData.map((p) => ({
          situacao: "sem_data" as const,
          texto: "Sem data",
          nome: DO_PRAZO[p].nome,
        })),
      ].filter((p) => !!p);
      return {
        titulo: a.codigo,
        href: ficha(a),
        textos: [a.descricao],
        etiquetas: prazos.map((p) => (
          <span key={p.nome} className="flex flex-wrap items-center gap-2">
            <EtiquetaDePrazo situacao={p.situacao}>{p.texto}</EtiquetaDePrazo>
            <span className="text-corpo">{p.nome}</span>
          </span>
        )),
      };
    }
    case "nc":
      return {
        titulo: a.titulo,
        href: enderecoDeNc({ item: a.id }),
        textos: [
          `Nº ${a.numero} · ${a.codigo}`,
          // Sem nome e com responsável: a pessoa não vê os nomes daqui.
          a.pessoa
            ? `Com ${a.pessoa}`
            : a.temResponsavel
              ? ""
              : "Sem responsável",
        ],
        etiquetas: [
          a.foraDoPrazo && a.prazo ? (
            <Etiqueta key="prazo" tom="critica" icone={CalendarX}>
              {`Fora do prazo há ${dias(diasEntre(a.prazo, hoje))}`}
            </Etiqueta>
          ) : null,
          a.gravidade === "alta" ? (
            <Etiqueta key="grave" tom="critica" icone={TriangleAlert}>
              Gravidade alta
            </Etiqueta>
          ) : null,
        ],
      };
    case "ronda":
      return {
        titulo: `Ronda de ${nomeDoTipo(a.tipo)}`,
        href: `/rondas/${a.rondaId}`,
        textos: [`${a.unidade} · ${a.resolvidos} de ${a.total} resolvidos`],
        etiquetas: [
          a.atrasada ? (
            <Etiqueta key="ronda" tom="critica" icone={CalendarX}>
              {`Atrasada há ${dias(diasEntre(a.fazerAte, hoje))}`}
            </Etiqueta>
          ) : (
            <Etiqueta key="ronda" tom="atencao" icone={CalendarClock}>
              {a.diasParaFechar === 0
                ? "O mês fecha hoje"
                : `O mês fecha em ${dias(a.diasParaFechar)}`}
            </Etiqueta>
          ),
        ],
      };
    case "justificativa":
      return {
        titulo: `${a.codigo}: ${a.motivo.toLocaleLowerCase("pt-BR")}`,
        href: `/rondas/${a.rondaId}`,
        textos: [
          [a.pessoa && `Enviada por ${a.pessoa}`, quando(a.em)]
            .filter(Boolean)
            .join(", "),
        ],
        etiquetas: [
          <Etiqueta key="j" tom="atencao" icone={MessageCircleQuestionMark}>
            Espera a sua resposta
          </Etiqueta>,
        ],
      };
    case "problema":
      return {
        titulo: a.problema,
        href: `/rondas/${a.rondaId}`,
        textos: [`${a.codigo} · ${quando(a.em)}`],
        etiquetas: [
          <Etiqueta key="p" tom="atencao" icone={CircleAlert}>
            Problema sem decisão
          </Etiqueta>,
        ],
      };
  }
}

export function Linha({
  alerta,
  hoje,
}: {
  alerta: LinhaDeAlerta;
  hoje: string;
}) {
  const p = partesDaLinha(alerta, hoje);
  const lugar = p.lugar;
  return (
    <li className="grid grid-cols-1 gap-2 py-4 wrap-anywhere md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-6">
      <div className="min-w-0">
        {p.href ? (
          <Link
            href={p.href}
            className="flex min-h-12 items-center text-subtitulo underline underline-offset-4"
          >
            {p.titulo}
          </Link>
        ) : (
          <p className="flex min-h-12 items-center text-subtitulo">
            {p.titulo}
          </p>
        )}
        {p.textos.filter(Boolean).map((t) => (
          <p key={t} className="text-corpo">
            {t}
          </p>
        ))}
      </div>
      <p className="text-corpo text-texto-suave md:pt-3">{lugar}</p>
      <div className="flex flex-col items-start gap-2 md:pt-3">
        {p.etiquetas}
      </div>
    </li>
  );
}
