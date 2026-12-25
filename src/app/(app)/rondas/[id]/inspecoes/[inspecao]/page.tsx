import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { inspecaoSalva } from "@/modulos/rondas/consulta";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { classesDoBotao } from "@/ui/classes-botao";
import { ImagemDaFoto } from "@/ui/foto";
import Carregando from "../../../../loading";
import { SemAcesso } from "../../../../sem-acesso";
import { quandoFoiFeita } from "../../../hora-da-inspecao";
import { NA_TELA } from "../../inspecionar/[equipamento]/na-tela";

export const metadata: Metadata = { title: "Inspeção" };

type Parametros = PageProps<"/rondas/[id]/inspecoes/[inspecao]">["params"];

const quando = (data: Date, hora = true) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(hora ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "America/Sao_Paulo",
  }).format(data);

async function Conteudo({ parametros }: { parametros: Parametros }) {
  const { ator } = await exigirContexto();
  const { id, inspecao } = await parametros;
  if (!pode(ator, "rondas.ver")) return <SemAcesso />;
  const salva = await inspecaoSalva(ator, inspecao);
  if (!salva || salva.rondaId !== id) notFound();
  const { equipamento } = salva;
  const resultado =
    salva.naoConformes === 0
      ? "Conforme"
      : `${salva.naoConformes} não ${salva.naoConformes === 1 ? "conforme" : "conformes"}`;

  return (
    <>
      <CabecalhoDaPagina
        titulo={`Inspeção de ${equipamento.codigo}`}
        caminho={[
          { href: "/rondas", rotulo: "Rondas" },
          { href: `/rondas/${id}`, rotulo: "Ronda" },
        ]}
      />
      <p className="mt-6 text-corpo text-texto-suave wrap-anywhere">
        {[
          quandoFoiFeita(
            {
              recebidaEm: salva.em,
              daFila: salva.daFila,
              feitaEm: salva.feitaEm,
            },
            quando,
          ),
          salva.autor,
          `Checklist versão ${salva.checklistVersao}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="mt-secao grid grid-cols-1 gap-4 md:max-w-[35rem]">
        {salva.substituidaEm && (
          <p className="rounded-controle bg-atencao-suave px-3 py-3 text-corpo text-atencao">
            Substituída em {quando(salva.substituidaEm, false)}
            {salva.motivoDaSubstituicao
              ? `: ${salva.motivoDaSubstituicao}`
              : "."}
          </p>
        )}
        <p className="text-subtitulo">{resultado}</p>
        <p className="text-corpo text-texto-suave">
          {[
            equipamento.descricao,
            salva.aberta === "qr" ? "Aberta pelo QR Code" : "Aberta pela lista",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {salva.observacao && (
          <p className="text-corpo wrap-anywhere">{salva.observacao}</p>
        )}
        <ul className="border-t border-linha">
          {salva.itens.map((item) => {
            const { icone: Icone, rotulo } = NA_TELA[item.resposta];
            return (
              <li
                key={item.itemId}
                className="grid grid-cols-1 gap-2 border-b border-linha py-3 wrap-anywhere"
              >
                <p className="text-corpo">{item.pergunta}</p>
                <p
                  className={`flex items-center gap-2 text-corpo font-semibold ${
                    item.resposta === "nao_conforme"
                      ? "text-critico"
                      : item.resposta === "conforme"
                        ? "text-ok"
                        : "text-texto-suave"
                  }`}
                >
                  <Icone className="size-5 shrink-0" aria-hidden="true" />
                  {rotulo}
                </p>
                {item.porque && <p className="text-corpo">{item.porque}</p>}
                {item.observacao && (
                  <p className="text-corpo">{item.observacao}</p>
                )}
                {item.fotos.map((f) => (
                  <figure key={f.id} className="grid grid-cols-1 gap-1">
                    <ImagemDaFoto
                      url={`/rondas/fotos/${f.id}`}
                      descricao={`Foto de ${equipamento.codigo}: ${item.problema.toLowerCase()}, ${quando(salva.em, false)}`}
                    />
                    {f.daGaleria && (
                      <figcaption className="text-corpo text-texto-suave">
                        Foto escolhida do aparelho
                      </figcaption>
                    )}
                  </figure>
                ))}
              </li>
            );
          })}
        </ul>
        {salva.podeRefazer && (
          <Link
            href={`/rondas/${id}/inspecionar/${equipamento.id}`}
            className={classesDoBotao({
              variante: "secundario",
              tamanho: "grande",
            })}
          >
            Inspecionar de novo
          </Link>
        )}
      </div>
    </>
  );
}

export default function Pagina({
  params,
}: PageProps<"/rondas/[id]/inspecoes/[inspecao]">) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo parametros={params} />
    </Suspense>
  );
}
