import { Archive } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { enderecoDoMural } from "@/modulos/mural/endereco";
import { enderecoDePessoas } from "@/modulos/organizacoes/endereco-de-pessoas";
import type { FichaAberta } from "@/modulos/organograma/acoes";
import { enderecoDeTreinamentos } from "@/modulos/treinamentos/endereco";
import { Etiqueta } from "@/ui/etiqueta";
import { EtiquetaDaAta, nomeDaAta } from "../atas/textos";
import { dataPorExtenso } from "../equipamentos/textos";
import { quandoFoiFeita } from "../rondas/hora-da-inspecao";
import { EtiquetaDoTreinamento } from "../treinamentos/textos";

// Os blocos da ficha de uma pessoa, dentro da janela da lista. São os mesmos
// da antiga página da Brigada: cada bloco vem de um módulo, que já cortou o
// que quem pede não vê. Aqui só se desenha; nada é lido.
//
// Sem "use client" de propósito: o arquivo não tem estado nem efeito, e quem
// o usa (a janela) já é do navegador.

/** Um bloco chega de três jeitos: sem o módulo, com falha, ou com os itens. */
type Estado<T> = null | { falhou: true } | { total: number; itens: T[] };
type ItemDe<B> = B extends { itens: (infer T)[] } ? T : never;

const DO_CERTIFICADO = {
  em_dia: "Em dia",
  breve: "Vence em 30 dias",
  vencido: "Vencido",
} as const;

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
/** "2026-12" vira "dezembro de 2026". */
const mesPorExtenso = (mes: string) => {
  const [ano, m] = mes.split("-");
  return `${MESES[Number(m) - 1] ?? mes} de ${ano}`;
};

const dia = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});

const quantas = (n: number, uma: string, varias: string) =>
  `${n} ${n === 1 ? uma : varias}`;

// O link fica com a altura do texto, mas o alvo de toque cresce para cima e
// para baixo (o `after`), sem empurrar as linhas vizinhas.
const ELO =
  "link-sublinhado relative font-medium after:absolute after:inset-x-0 after:-inset-y-3.5 after:content-['']";

/**
 * Um bloco da ficha. Sem o módulo, não aparece. Com falha, diz que falhou só
 * ali. O número do título é o do que quem pede vê: por isso nunca "de N".
 */
function Bloco<T>({
  titulo,
  bloco,
  vazio,
  nota,
  origem,
  children,
}: {
  titulo: string;
  bloco: Estado<T>;
  /** O que dizer quando não há item nenhum. */
  vazio: string;
  /** Uma frase fixa embaixo do título (por exemplo, o período). */
  nota?: string;
  /** A tela de onde o bloco vem, para quem quer ver tudo. */
  origem?: { href: string; rotulo: string };
  children: (item: T) => ReactNode;
}) {
  if (bloco === null) return null;
  const falhou = "falhou" in bloco;
  return (
    <section className="grid grid-cols-1 gap-2">
      <h3 className="font-semibold">
        {titulo}
        {!falhou && bloco.total > 0 ? ` (${bloco.total})` : ""}
      </h3>
      {nota && <p className="text-apoio">{nota}</p>}
      {falhou ? (
        // Sem botão de tentar de novo aqui: pedir a ficha outra vez conta no
        // limite de aberturas. Fechar e abrir a janela é o gesto para isso.
        <p className="text-apoio">
          Esta parte não carregou. Feche e abra a janela para tentar de novo.
        </p>
      ) : bloco.itens.length === 0 ? (
        <p className="text-apoio">{vazio}</p>
      ) : (
        <>
          <ul className="overflow-hidden rounded-cartao border border-borda">
            {bloco.itens.map((item, i) => (
              <li
                // Os itens não mudam de ordem numa janela só de leitura.
                // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                key={i}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-borda px-4 py-2 wrap-anywhere last:border-b-0"
              >
                {children(item)}
              </li>
            ))}
          </ul>
          {bloco.total > bloco.itens.length && (
            <p className="text-apoio">
              Mostrando os {bloco.itens.length} primeiros.
            </p>
          )}
        </>
      )}
      {origem && (
        <p>
          <Link
            href={origem.href}
            className="link-sublinhado inline-flex min-h-comando items-center"
          >
            {origem.rotulo}
          </Link>
        </p>
      )}
    </section>
  );
}

const linha = "min-w-0 flex-1 basis-64";

export function BlocosDaFicha({
  ficha,
  cargosSemLink = false,
}: {
  ficha: FichaAberta;
  /** No Perfil: quem não abre a lista de Pessoas não ganha link para ela. */
  cargosSemLink?: boolean;
}) {
  return (
    <>
      <Bloco<ItemDe<FichaAberta["cargos"]>>
        titulo="Cargos"
        bloco={ficha.cargos}
        vazio="Nenhum cargo que você veja."
      >
        {(c) => (
          <>
            <div className={linha}>
              {/* Leva a quem mais tem este cargo no mesmo lugar. Só ids no
                  endereço. */}
              {cargosSemLink ? (
                <p className="font-medium">{c.nome}</p>
              ) : (
                <Link
                  href={enderecoDePessoas({
                    aba: "brigada",
                    cargoId: c.id,
                    unidadeId: c.edificacaoId ? null : c.unidadeId,
                    edificacaoId: c.edificacaoId,
                  })}
                  className={ELO}
                >
                  {c.nome}
                </Link>
              )}
              <p className="text-apoio">{c.lugar ?? "Empresa inteira"}</p>
            </div>
            {c.lugarArquivado && (
              <Etiqueta tom="neutra" icone={Archive}>
                Lugar arquivado
              </Etiqueta>
            )}
          </>
        )}
      </Bloco>

      <Bloco<ItemDe<FichaAberta["certificados"]>>
        titulo="Certificados"
        bloco={ficha.certificados}
        vazio="Nenhum treinamento concluído que você veja."
        origem={{
          href: enderecoDeTreinamentos({ aba: "vencimentos" }),
          rotulo: "Abrir os vencimentos",
        }}
      >
        {(c) => (
          <>
            <div className={linha}>
              {/* Sem o id da turma, quem pede não pode abri-la: sem link. */}
              {c.treinamentoId ? (
                <Link href={`/treinamentos/${c.treinamentoId}`} className={ELO}>
                  {c.tipo}
                </Link>
              ) : (
                <p className="font-medium">{c.tipo}</p>
              )}
              <p className="text-apoio">
                {[
                  `Concluído em ${dataPorExtenso(c.data)}`,
                  c.venceEm
                    ? `Vence em ${dataPorExtenso(c.venceEm)}`
                    : "Sem validade",
                  c.tipoArquivado ? "Curso arquivado" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <p>{DO_CERTIFICADO[c.situacao]}</p>
          </>
        )}
      </Bloco>

      <Bloco<ItemDe<FichaAberta["turmas"]>>
        titulo="Treinamentos"
        bloco={ficha.turmas}
        vazio="Nenhuma turma que você veja."
        origem={{ href: "/treinamentos", rotulo: "Abrir os treinamentos" }}
      >
        {(t) => (
          <>
            <div className={linha}>
              <Link href={`/treinamentos/${t.id}`} className={ELO}>
                {t.tipo}
              </Link>
              <p className="text-apoio">
                {[
                  dataPorExtenso(t.data),
                  t.lugar ?? "Empresa inteira",
                  t.presenca === "presente"
                    ? "Presente"
                    : t.presenca === "ausente"
                      ? "Ausente"
                      : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <EtiquetaDoTreinamento situacao={t.situacao} />
          </>
        )}
      </Bloco>

      <Bloco<ItemDe<FichaAberta["atas"]>>
        titulo="Atas"
        bloco={ficha.atas}
        vazio="Nenhuma ata que você veja."
        origem={{ href: "/atas", rotulo: "Abrir as atas" }}
      >
        {(a) => (
          <>
            <div className={linha}>
              <Link href={`/atas/${a.id}`} className={ELO}>
                {nomeDaAta(a.numero, a.titulo)}
              </Link>
              <p className="text-apoio">
                {[
                  dataPorExtenso(a.data),
                  a.lugar ?? "Empresa inteira",
                  // Rascunho ainda não se assina: não diz nada. Null: quem
                  // pede não cuida desta ata e não sabe quem assinou; traço,
                  // nunca "não assinou".
                  a.situacao === "rascunho"
                    ? null
                    : a.assinou === null
                      ? "Assinatura: —"
                      : a.assinou === "atual"
                        ? "Assinou"
                        : a.assinou === "anterior"
                          ? "Assinou a versão anterior"
                          : "Não assinou",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <EtiquetaDaAta situacao={a.situacao} />
          </>
        )}
      </Bloco>

      {ficha.inspecoes !== null && (
        <div className="grid grid-cols-1 gap-2">
          <Bloco<ItemDe<FichaAberta["inspecoes"]>>
            titulo="Inspeções"
            bloco={ficha.inspecoes}
            nota={
              "porMes" in ficha.inspecoes
                ? `Dos últimos ${ficha.inspecoes.porMes.length} meses.`
                : undefined
            }
            vazio="Nenhuma inspeção que você veja neste período."
            origem={{ href: "/rondas", rotulo: "Abrir as rondas" }}
          >
            {(i) => (
              <div className={linha}>
                <Link href={`/rondas/inspecoes/${i.id}`} className={ELO}>
                  {i.codigo} · {i.tipo}
                </Link>
                <p className="text-apoio">
                  {[
                    quandoFoiFeita(
                      {
                        recebidaEm: i.salvaEm,
                        daFila: i.daFila,
                        feitaEm: i.feitaEm,
                      },
                      (data) => dia.format(data),
                    ),
                    i.lugar ?? "Empresa inteira",
                    i.naoConformes > 0
                      ? quantas(
                          i.naoConformes,
                          "item não conforme",
                          "itens não conformes",
                        )
                      : "Tudo conforme",
                  ].join(" · ")}
                </p>
              </div>
            )}
          </Bloco>
          {"porMes" in ficha.inspecoes && (
            <p className="text-apoio">
              {ficha.inspecoes.porMes
                .map((m) => `${mesPorExtenso(m.mes)}: ${m.total}`)
                .join(" · ")}
            </p>
          )}
        </div>
      )}

      <Bloco<ItemDe<FichaAberta["avisos"]>>
        titulo="Avisos importantes por ler"
        bloco={ficha.avisos}
        vazio="Nenhum aviso importante por ler."
        origem={{ href: "/mural", rotulo: "Abrir o mural" }}
      >
        {(a) => (
          <div className={linha}>
            <Link href={enderecoDoMural({ aviso: a.id })} className={ELO}>
              {a.titulo}
            </Link>
            <p className="text-apoio">
              {[
                `Vale desde ${dataPorExtenso(a.valeDe)}`,
                a.lugar ?? "Empresa inteira",
              ].join(" · ")}
            </p>
          </div>
        )}
      </Bloco>
    </>
  );
}
