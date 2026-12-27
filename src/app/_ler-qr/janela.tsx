"use client";

// Ler a etiqueta: câmera, código digitado e o que cada leitura responde
// (qr-code.md, seção 5). Quem decide o que o código é, é o servidor.

import { X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { enderecoDaLista } from "@/modulos/equipamentos/endereco-da-lista";
import { DO_TIPO } from "@/modulos/equipamentos/regras";
import { buscarPorCodigo, lerNaRonda } from "@/modulos/etiquetas/acoes";
import { caminhoDaEtiqueta, ehCodigoDoQr } from "@/modulos/etiquetas/endereco";
import type { Leitura } from "@/modulos/etiquetas/leitura";
import { enderecoDaRonda } from "@/modulos/rondas/endereco";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { Leitor } from "@/ui/leitor";

type Passo =
  | { o: "camera" }
  | { o: "digitar"; erro?: string; vez: number }
  | { o: "procurando" }
  | { o: "de_fora" }
  | { o: "sem_rede"; refazer: () => void }
  | { o: "lido"; leitura: Leitura };

/** Só o endereço deste sistema. O de fora nunca é aberto nem mostrado. */
function codigoDaEtiqueta(texto: string) {
  // `URL.parse` não existe em navegador um pouco mais antigo.
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;
  const codigo = url.pathname.startsWith("/q/") ? url.pathname.slice(3) : "";
  return ehCodigoDoQr(codigo) ? codigo : null;
}

const ficha = (l: { tipo: keyof typeof DO_TIPO; equipamentoId: string }) =>
  // O equipamento abre em janela, por cima da lista (T-135).
  enderecoDaLista({ item: l.equipamentoId });

const quando = (d: Date) => {
  const em = new Date(d);
  const fuso = { timeZone: "America/Sao_Paulo" } as const;
  return `em ${em.toLocaleDateString("pt-BR", fuso)}, às ${em.toLocaleTimeString(
    "pt-BR",
    { ...fuso, hour: "2-digit", minute: "2-digit" },
  )}`;
};

export function JanelaDeLeitura({
  rondaId,
  tipoDaRonda,
  voltarFocoA,
  aoFechar,
}: {
  rondaId?: string;
  /** Para não dizer "da ronda de extintores" dentro de uma de extintores. */
  tipoDaRonda?: string;
  voltarFocoA: HTMLElement | null;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const [passo, setPasso] = useState<Passo>({ o: "camera" });
  const [texto, setTexto] = useState("");
  const titulo = useRef<HTMLHeadingElement>(null);
  const aberta = useRef(true);
  useEffect(() => {
    aberta.current = true;
    return () => {
      aberta.current = false;
    };
  }, []);

  // A cada passo, o foco vai ao título, que é também o que o leitor de tela lê.
  useEffect(() => {
    if (passo.o !== "digitar") titulo.current?.focus();
  }, [passo.o]);

  const ir = (para: string) => {
    aoFechar();
    router.push(para);
  };

  const inspecionar = (
    l: { rondaId: string; equipamentoId: string },
    qr?: string,
  ) =>
    `/rondas/${l.rondaId}/inspecionar/${l.equipamentoId}${qr ? `?qr=${qr}` : ""}`;
  const lidoPelaCamera = useRef<string>(undefined);

  const procurar = async (
    buscar: () => Promise<Leitura>,
    tratar: (l: Leitura) => void,
  ) => {
    setPasso({ o: "procurando" });
    try {
      const l = await buscar();
      if (aberta.current) tratar(l);
    } catch {
      if (aberta.current) {
        setPasso({
          o: "sem_rede",
          refazer: () => procurar(buscar, tratar),
        });
      }
    }
  };

  /** Sem conexão, sair daqui daria na página de erro do navegador. */
  const abrirFora = async (endereco: string) => {
    setPasso({ o: "procurando" });
    try {
      // Só para saber se há conexão. Um arquivo fixo, que não passa pelo
      // banco: pedir o próprio /q, mesmo com HEAD, faz o mesmo que abri-lo e
      // pode fechar o mês. Qualquer resposta serve; só o erro de rede não.
      await fetch("/favicon.ico", { method: "HEAD", cache: "no-store" });
    } catch {
      if (aberta.current) {
        setPasso({ o: "sem_rede", refazer: () => abrirFora(endereco) });
      }
      return;
    }
    if (aberta.current) window.location.assign(endereco);
  };

  const aoLer = (lido: string) => {
    const codigo = codigoDaEtiqueta(lido);
    if (!codigo) return setPasso({ o: "de_fora" });
    lidoPelaCamera.current = codigo;
    if (!rondaId) {
      // Fora da ronda é como a câmera do celular: o servidor escolhe a tela.
      abrirFora(caminhoDaEtiqueta(codigo));
      return;
    }
    procurar(
      () => lerNaRonda(rondaId, codigo),
      (l) => {
        if (l.resultado === "pendente") ir(inspecionar(l, codigo));
        else setPasso({ o: "lido", leitura: l });
      },
    );
  };

  const abrirDigitado = (e: FormEvent) => {
    e.preventDefault();
    const valor = texto.trim();
    if (!valor) {
      setPasso((p) => ({
        o: "digitar",
        erro: "Digite o código.",
        vez: p.o === "digitar" ? p.vez + 1 : 1,
      }));
      return;
    }
    const vez = passo.o === "digitar" ? passo.vez + 1 : 1;
    lidoPelaCamera.current = undefined;
    procurar(
      () => buscarPorCodigo(valor, rondaId),
      (l) => {
        if (l.resultado === "nao_encontrado") {
          setPasso({
            o: "digitar",
            erro: "Nenhum equipamento com este código entre os que você vê.",
            vez,
          });
        } else if (rondaId) {
          if (l.resultado === "pendente") ir(inspecionar(l));
          else setPasso({ o: "lido", leitura: l });
        } else if (l.verFicha) ir(ficha(l));
        else if (l.resultado === "pendente") ir(inspecionar(l));
        else setPasso({ o: "lido", leitura: l });
      },
    );
  };

  const lerOutro = (primario = true) => (
    <Botao
      tamanho="grande"
      variante={primario ? "primario" : "secundario"}
      onClick={() => setPasso({ o: "camera" })}
    >
      Ler outro
    </Botao>
  );
  const link = (href: string, rotulo: string, primario = false) => (
    <Link
      href={href}
      onClick={aoFechar}
      className={classesDoBotao({
        tamanho: "grande",
        variante: primario ? "primario" : "secundario",
      })}
    >
      {rotulo}
    </Link>
  );

  /** A linha da tabela 5.3 que o servidor respondeu. */
  const resposta = (
    l: Leitura,
  ): { titulo: string; texto?: string; botoes: React.ReactNode } => {
    const qr = lidoPelaCamera.current;
    if (l.resultado === "nao_encontrado") {
      return {
        titulo: "Equipamento não encontrado",
        texto: "Confira se a etiqueta é da sua empresa.",
        botoes: (
          <>
            {lerOutro()}
            <Botao
              variante="secundario"
              tamanho="grande"
              onClick={() => setPasso({ o: "digitar", vez: 0 })}
            >
              Digitar o código
            </Botao>
          </>
        ),
      };
    }
    const comFicha = l.verFicha && link(ficha(l), "Ver ficha");
    const simples = (titulo: string, texto?: string) => ({
      titulo,
      texto,
      botoes: (
        <>
          {lerOutro()}
          {comFicha}
        </>
      ),
    });
    switch (l.resultado) {
      case "ja_inspecionado":
        return {
          titulo: `${l.codigo} já foi inspecionado`,
          texto: `${l.por ? `Por ${l.por}, ` : ""}${l.por ? quando(l.em) : quando(l.em).replace("em", "Em")}.`,
          botoes: (
            <>
              {lerOutro()}
              {link(
                enderecoDaRonda(l.rondaId, { inspecao: l.inspecaoId }),
                "Ver a inspeção",
              )}
            </>
          ),
        };
      case "de_outra_pessoa":
        return {
          titulo: `Este pavimento é de ${l.pessoas.join(", ") || "outra pessoa"}`,
          texto: `${l.codigo} está em ${l.pavimento}.${
            l.justificado ? " Há uma justificativa esperando o chefe." : ""
          }`,
          botoes: (
            <>
              {link(inspecionar(l, qr), "Inspecionar mesmo assim", true)}
              {lerOutro(false)}
            </>
          ),
        };
      case "outra_ronda": {
        const ronda = `ronda de ${DO_TIPO[l.tipo].nome.toLowerCase()}`;
        return {
          titulo: `Este é o ${l.codigo}, ${l.tipo === tipoDaRonda ? "de outra" : "da"} ${ronda}`,
          botoes: (
            <>
              {link(
                inspecionar(l, qr),
                `Inspecionar na ${l.tipo === tipoDaRonda ? "outra ronda" : ronda}`,
                true,
              )}
              {lerOutro(false)}
            </>
          ),
        };
      }
      case "pendente":
        return {
          titulo: `${l.codigo} falta inspecionar`,
          botoes: (
            <>
              {link(inspecionar(l, qr), "Inspecionar", true)}
              {lerOutro(false)}
            </>
          ),
        };
      case "justificativa_aceita":
        return simples(
          `${l.codigo} está resolvido como sem acesso`,
          "O chefe aceitou a justificativa.",
        );
      case "ronda_fechou":
        return {
          titulo: "Esta ronda já fechou",
          texto: `${l.codigo} está na ronda deste mês.`,
          botoes: (
            <>
              {link(inspecionar(l, qr), "Inspecionar na ronda nova", true)}
              {lerOutro(false)}
            </>
          ),
        };
      case "manutencao":
        return simples(
          `${l.codigo} está em manutenção no cadastro`,
          "Se ele já voltou, avise o chefe de brigada.",
        );
      case "retirado":
        return simples(
          `${l.codigo} foi retirado de uso`,
          "Ele não deveria estar aqui. Avise o chefe de brigada.",
        );
      case "fora_de_ronda":
        return simples(`${l.codigo} não está em uma ronda aberta`);
      default:
        return simples("Você não faz rondas neste prédio");
    }
  };

  const tela = (): {
    titulo: string;
    texto?: string;
    corpo: React.ReactNode;
  } => {
    switch (passo.o) {
      case "camera":
        return {
          titulo: "Ler QR Code",
          corpo: (
            <Leitor
              aoLer={aoLer}
              aoDigitar={() => setPasso({ o: "digitar", vez: 0 })}
            />
          ),
        };
      case "digitar":
        return {
          titulo: "Digitar o código",
          corpo: (
            <form
              onSubmit={abrirDigitado}
              noValidate
              className="grid grid-cols-1 gap-3"
            >
              <Campo
                // Recusa repetida é anunciada de novo.
                key={passo.vez}
                name="codigo"
                rotulo="Código escrito na etiqueta"
                ajuda="Exemplo: EXT-014"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                erro={passo.erro}
                autoCapitalize="characters"
                autoComplete="off"
                autoFocus
              />
              <Botao type="submit" tamanho="grande">
                Abrir
              </Botao>
              <Botao
                variante="secundario"
                tamanho="grande"
                onClick={() => setPasso({ o: "camera" })}
              >
                Usar a câmera
              </Botao>
            </form>
          ),
        };
      case "procurando":
        return {
          titulo: "Procurando o equipamento",
          corpo: (
            <motion.div
              aria-hidden="true"
              className="h-1 rounded-full bg-texto-suave"
              animate={{ opacity: [0.3, 1, 0.3] }}
              transition={{ duration: 1.2, repeat: Number.POSITIVE_INFINITY }}
            />
          ),
        };
      case "de_fora":
        return {
          titulo: "Este não é um QR Code do Controle de Brigada",
          texto: "Procure a etiqueta com um código como EXT-014.",
          corpo: lerOutro(),
        };
      case "sem_rede":
        return {
          titulo: "Sem internet",
          texto: "Para abrir a etiqueta, é preciso conexão.",
          corpo: (
            <Botao tamanho="grande" onClick={passo.refazer}>
              Tentar de novo
            </Botao>
          ),
        };
      case "lido": {
        const r = resposta(passo.leitura);
        return {
          titulo: r.titulo,
          texto: r.texto,
          corpo: <div className="grid grid-cols-1 gap-3">{r.botoes}</div>,
        };
      }
    }
  };
  const atual = tela();

  return (
    <Dialog.Root open onOpenChange={(v) => !v && aoFechar()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-veu" />
        <Dialog.Content
          asChild
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (voltarFocoA?.isConnected) voltarFocoA.focus();
          }}
          {...(atual.texto ? {} : { "aria-describedby": undefined })}
        >
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-0 z-40 flex flex-col gap-4 overflow-y-auto bg-painel px-pagina pt-[env(safe-area-inset-top)] pb-[calc(1rem+env(safe-area-inset-bottom))] md:inset-0 md:m-auto md:h-fit md:max-h-[95dvh] md:max-w-[28rem] md:rounded-cartao md:border md:border-linha md:p-cartao md:shadow-cartao"
          >
            <div className="flex min-h-14 items-start gap-2 pt-2 md:pt-0">
              <Dialog.Title
                ref={titulo}
                tabIndex={-1}
                className="min-w-0 flex-1 pt-2 text-subtitulo wrap-anywhere focus:outline-none"
              >
                {atual.titulo}
              </Dialog.Title>
              <Dialog.Close
                aria-label="Fechar"
                className="flex size-toque shrink-0 items-center justify-center rounded-full hover:bg-fundo-recuo"
              >
                <X className="size-6" aria-hidden="true" />
              </Dialog.Close>
            </div>
            {atual.texto && (
              <Dialog.Description className="text-corpo">
                {atual.texto}
              </Dialog.Description>
            )}
            {atual.corpo}
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
