import { Archive, CircleSlash, MailCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { ipDaRequisicao } from "@/modulos/identidade/ip";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { RegraDeNegocio } from "@/modulos/organizacoes/regra";
import {
  fichaDoBrigadista,
  MESES_DE_INSPECOES,
  MUITAS_FICHAS,
} from "@/modulos/organograma/ficha";
import { AvisoDeErro } from "@/ui/aviso";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Etiqueta } from "@/ui/etiqueta";
import { EtiquetaDaAta, nomeDaAta } from "../../../atas/textos";
import { dataPorExtenso } from "../../../equipamentos/textos";
import Carregando from "../../../loading";
import { ParteComFalha } from "../../../painel/tentar-de-novo";
import { quandoFoiFeita } from "../../../rondas/hora-da-inspecao";
import { EtiquetaDoTreinamento } from "../../../treinamentos/textos";
import { enderecoDoLugar, quantas } from "../../textos";

export const metadata: Metadata = { title: "Ficha do brigadista" };

type Ficha = NonNullable<Awaited<ReturnType<typeof fichaDoBrigadista>>>;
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
    <section className="grid gap-3">
      <h2 className="text-subtitulo">
        {titulo}
        {!falhou && bloco.total > 0 ? ` (${bloco.total})` : ""}
      </h2>
      {nota && <p className="text-texto-suave">{nota}</p>}
      {falhou ? (
        <ParteComFalha />
      ) : bloco.itens.length === 0 ? (
        <p className="text-texto-suave">{vazio}</p>
      ) : (
        <>
          <ul className="-mx-pagina border-t border-linha">
            {bloco.itens.map((item, i) => (
              <li
                // Os itens não mudam de ordem numa página só de leitura.
                // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                key={i}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-linha px-pagina py-3 wrap-anywhere"
              >
                {children(item)}
              </li>
            ))}
          </ul>
          {bloco.total > bloco.itens.length && (
            <p className="text-texto-suave">
              Mostrando os {bloco.itens.length} primeiros.
            </p>
          )}
        </>
      )}
      {origem && (
        <p>
          <Link href={origem.href} className="link-sublinhado">
            {origem.rotulo}
          </Link>
        </p>
      )}
    </section>
  );
}

const linha = "min-w-0 flex-1 basis-64";

async function Conteudo({ id }: { id: Promise<{ id: string }> }) {
  // Em produção o Next roda esta página duas vezes no mesmo pedido: a passada
  // de verdade e uma pré-renderização "de execução", que também tem os cookies
  // e por isso chegava a ler a ficha inteira (e a gravar a abertura) uma
  // segunda vez. `connection()` só se resolve na passada de verdade: a outra
  // para aqui, antes de qualquer leitura.
  await connection();
  const { ator } = await exigirContexto();
  // Null: não existe, é de outra empresa ou quem pede não vê. Tudo igual.
  // O endereço de rede vai para a auditoria: abrir a ficha de outra pessoa
  // fica registrado pelo servidor (uma linha por dia).
  let ficha: Awaited<ReturnType<typeof fichaDoBrigadista>>;
  try {
    ficha = await fichaDoBrigadista(
      ator,
      (await id).id,
      await ipDaRequisicao(),
    );
  } catch (erro) {
    // O freio do servidor: fichas demais em pouco tempo. A frase vem pronta e
    // fica no lugar da ficha, com o mesmo título para qualquer pessoa pedida:
    // a recusa não diz se a ficha existe. Outro erro segue para a tela de erro.
    if (!(erro instanceof RegraDeNegocio && erro.campo === MUITAS_FICHAS)) {
      throw erro;
    }
    return (
      <>
        <CabecalhoDaPagina
          titulo="Ficha do brigadista"
          caminho={[{ href: "/brigada", rotulo: "Brigada por lugar" }]}
        />
        <div className="mt-secao text-corpo">
          <AvisoDeErro mensagem={erro.message} />
        </div>
      </>
    );
  }
  // Fora do `try`: o `notFound()` também funciona lançando um erro.
  if (!ficha) notFound();
  const { pessoa } = ficha;

  return (
    <>
      <CabecalhoDaPagina
        titulo={pessoa.nome}
        caminho={[{ href: "/brigada", rotulo: "Brigada por lugar" }]}
      />
      <div className="mt-secao grid grid-cols-1 gap-secao text-corpo">
        <div className="flex flex-wrap items-center gap-3">
          {pessoa.euMesmo && <p>Esta é a sua ficha.</p>}
          {pessoa.situacao === "suspensa" && (
            <Etiqueta tom="atencao" icone={CircleSlash}>
              Acesso suspenso
            </Etiqueta>
          )}
          {pessoa.situacao === "convidada" && (
            <Etiqueta tom="neutra" icone={MailCheck}>
              Ainda não entrou
            </Etiqueta>
          )}
          {pessoa.email && (
            <p className="text-texto-suave wrap-anywhere">{pessoa.email}</p>
          )}
        </div>

        <Bloco<ItemDe<Ficha["cargos"]>>
          titulo="Cargos"
          bloco={ficha.cargos}
          vazio="Nenhum cargo que você veja."
          origem={{ href: "/brigada", rotulo: "Abrir a Brigada por lugar" }}
        >
          {(c) => (
            <>
              <div className={linha}>
                {/* Leva a quem mais tem este cargo no mesmo lugar. */}
                <Link
                  href={enderecoDoLugar(c, { cargo: c.id })}
                  className="link-sublinhado font-medium"
                >
                  {c.nome}
                </Link>
                <p className="text-texto-suave">
                  {c.lugar ?? "Empresa inteira"}
                </p>
              </div>
              {/* A mesma marca da árvore: o prédio ou a unidade saiu de uso. */}
              {c.lugarArquivado && (
                <Etiqueta tom="neutra" icone={Archive}>
                  Lugar arquivado
                </Etiqueta>
              )}
            </>
          )}
        </Bloco>

        <Bloco<ItemDe<Ficha["certificados"]>>
          titulo="Certificados"
          bloco={ficha.certificados}
          vazio="Nenhum treinamento concluído que você veja."
          origem={{
            href: "/treinamentos/vencimentos",
            rotulo: "Abrir os vencimentos",
          }}
        >
          {(c) => (
            <>
              <div className={linha}>
                {/* Sem o id da turma, quem pede não pode abri-la: sem link. */}
                {c.treinamentoId ? (
                  <Link
                    href={`/treinamentos/${c.treinamentoId}`}
                    className="link-sublinhado font-medium"
                  >
                    {c.tipo}
                  </Link>
                ) : (
                  <p className="font-medium">{c.tipo}</p>
                )}
                <p className="text-texto-suave">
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

        <Bloco<ItemDe<Ficha["turmas"]>>
          titulo="Treinamentos"
          bloco={ficha.turmas}
          vazio="Nenhuma turma que você veja."
          origem={{ href: "/treinamentos", rotulo: "Abrir os treinamentos" }}
        >
          {(t) => (
            <>
              <div className={linha}>
                <Link
                  href={`/treinamentos/${t.id}`}
                  className="link-sublinhado font-medium"
                >
                  {t.tipo}
                </Link>
                <p className="text-texto-suave">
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

        <Bloco<ItemDe<Ficha["atas"]>>
          titulo="Atas"
          bloco={ficha.atas}
          vazio="Nenhuma ata que você veja."
          origem={{ href: "/atas", rotulo: "Abrir as atas" }}
        >
          {(a) => (
            <>
              <div className={linha}>
                <Link
                  href={`/atas/${a.id}`}
                  className="link-sublinhado font-medium"
                >
                  {nomeDaAta(a.numero, a.titulo)}
                </Link>
                <p className="text-texto-suave">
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
          <div className="grid gap-3">
            <Bloco<ItemDe<Ficha["inspecoes"]>>
              titulo="Inspeções"
              bloco={ficha.inspecoes}
              nota={`Dos últimos ${MESES_DE_INSPECOES} meses.`}
              vazio="Nenhuma inspeção que você veja neste período."
              origem={{ href: "/rondas", rotulo: "Abrir as rondas" }}
            >
              {(i) => (
                <div className={linha}>
                  <Link
                    href={`/rondas/inspecoes/${i.id}`}
                    className="link-sublinhado font-medium"
                  >
                    {i.codigo} · {i.tipo}
                  </Link>
                  <p className="text-texto-suave">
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
              <p className="text-texto-suave">
                {ficha.inspecoes.porMes
                  .map((m) => `${mesPorExtenso(m.mes)}: ${m.total}`)
                  .join(" · ")}
              </p>
            )}
          </div>
        )}
        <Bloco<ItemDe<Ficha["avisos"]>>
          titulo="Avisos importantes por ler"
          bloco={ficha.avisos}
          vazio="Nenhum aviso importante por ler."
          origem={{ href: "/mural", rotulo: "Abrir o mural" }}
        >
          {(a) => (
            <div className={linha}>
              <Link
                href={`/mural/${a.id}`}
                className="link-sublinhado font-medium"
              >
                {a.titulo}
              </Link>
              <p className="text-texto-suave">
                {[
                  `Vale desde ${dataPorExtenso(a.valeDe)}`,
                  a.lugar ?? "Empresa inteira",
                ].join(" · ")}
              </p>
            </div>
          )}
        </Bloco>
      </div>
    </>
  );
}

export default function Pagina(props: PageProps<"/brigada/pessoas/[id]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo id={props.params} />
    </Suspense>
  );
}
