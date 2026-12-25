"use client";

// A tela da página sem sessão. Lê a marca do aparelho e os pacotes guardados;
// deixa inspecionar e pôr na fila. NÃO envia e NÃO fala com o servidor: nada
// de ação, de busca nem de sessão, aqui e em tudo o que este arquivo importa.

import { CloudOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DO_TIPO, type Tipo } from "@/modulos/equipamentos/regras";
import type { PacoteDoPavimento } from "@/modulos/rondas/pacote";
import { Botao } from "@/ui/botao";
import {
  aoMudar,
  esperaConfirmacao,
  limparVencidos,
  type NaFila,
  pacotesDe,
  temGuarda,
} from "../../(app)/rondas/sem-sinal/guarda";
import {
  abertaHaTempoDemais,
  DIAS_COM_A_PAGINA_ABERTA,
  lerMarca,
  type MarcaDoAparelho,
} from "../../(app)/rondas/sem-sinal/marca-do-aparelho";
import {
  ModoSemSinal,
  quando,
} from "../../(app)/rondas/sem-sinal/modo-sem-sinal";
import { useAbreSemRede } from "../../(app)/rondas/sem-sinal/registrar";
import { useFila } from "../../(app)/rondas/sem-sinal/use-guardado";

const conta = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

/** O nome da ronda, pelo tipo do equipamento; sem nome conhecido, só "Ronda". */
const nomeDaRonda = (tipo: string) =>
  tipo in DO_TIPO ? DO_TIPO[tipo as Tipo].nome : "Ronda";

export function RondaSemSessao() {
  // `undefined`: ainda não olhou o aparelho (no servidor não há o que olhar).
  const [marca, setMarca] = useState<MarcaDoAparelho | null>();
  // A hora em que ESTA página foi aberta. Aberta há tempo demais, ela para de
  // trabalhar: um conserto só chega a quem recarrega com internet.
  // Só se anota no navegador, depois de montar: a hora não pode entrar no
  // texto fixo que o servidor prepara e que fica guardado no aparelho.
  const abertaEm = useRef<number | null>(null);
  const [velha, setVelha] = useState(false);
  useEffect(() => {
    abertaEm.current ??= Date.now();
    const desde = abertaEm.current;
    const ver = () => {
      setMarca(lerMarca());
      setVelha(abertaHaTempoDemais(desde, Date.now()));
    };
    ver();
    // A marca pode sumir com a página aberta: Sair em outra aba, ou vencer.
    window.addEventListener("storage", ver);
    const relogio = setInterval(ver, 60_000);
    return () => {
      window.removeEventListener("storage", ver);
      clearInterval(relogio);
    };
  }, []);

  if (marca === undefined) {
    return <p className="mt-4 text-corpo text-texto-suave">Um instante.</p>;
  }
  if (velha) return <AbertaHaTempoDemais />;
  if (!marca || !temGuarda()) return <SemNada />;
  return <DaConta marca={marca} />;
}

function AbertaHaTempoDemais() {
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 text-corpo">
      <p>
        Esta página está aberta há mais de {DIAS_COM_A_PAGINA_ABERTA} dias.
        Feche-a e abra de novo com internet para atualizar. O que estava
        guardado continua neste aparelho.
      </p>
    </div>
  );
}

function SemNada() {
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 text-corpo">
      <p>
        Não há pavimento guardado neste aparelho. Abra o sistema com internet e,
        na ronda, toque em “Guardar para usar sem sinal”.
      </p>
      {/* Link comum, de propósito: recarrega a página inteira. */}
      <a href="/rondas" className="link-sublinhado justify-self-start">
        Abrir as rondas
      </a>
    </div>
  );
}

function DaConta({ marca }: { marca: MarcaDoAparelho }) {
  const abreSemRede = useAbreSemRede();
  const { fila, falhou } = useFila(marca.chaveLocal);
  const [pacotes, setPacotes] = useState<PacoteDoPavimento[]>();
  const [aberto, setAberto] = useState<PacoteDoPavimento>();

  useEffect(() => {
    let vivo = true;
    const ler = () =>
      limparVencidos()
        .catch(() => {})
        .then(() => pacotesDe(marca.chaveLocal))
        .then((p) => {
          if (vivo) setPacotes(p);
        })
        .catch(() => {
          if (vivo) setPacotes([]);
        });
    void ler();
    const parar = aoMudar(() => void ler());
    return () => {
      vivo = false;
      parar();
    };
  }, [marca.chaveLocal]);

  if (!pacotes) {
    return <p className="mt-4 text-corpo text-texto-suave">Um instante.</p>;
  }
  const valem = pacotes
    .filter((p) => Date.parse(p.valeAte) > Date.now())
    .sort((a, b) =>
      `${a.pavimento.edificacao} ${a.pavimento.nome}`.localeCompare(
        `${b.pavimento.edificacao} ${b.pavimento.nome}`,
        "pt-BR",
      ),
    );
  if (valem.length === 0 && fila.length === 0) return <SemNada />;

  const guardadas = fila.filter((i) => i.estado === "pendente" && i.pedido);
  // Uma ronda por linha: é para lá que a pessoa vai, com rede, para enviar.
  const rondasComFila = [...new Set(guardadas.map((i) => i.rondaId))];
  const nomeDe = (rondaId: string) => {
    const p = pacotes.find((x) => x.ronda.id === rondaId);
    return p ? nomeDaRonda(p.ronda.tipo) : "a ronda";
  };

  return (
    <div className="mt-4 grid grid-cols-1 gap-6 text-corpo wrap-anywhere">
      <p className="rounded-controle bg-fundo-recuo px-3 py-3">
        Esta página abre sem conferir quem está com o aparelho. O que for feito
        aqui fica guardado e só é enviado depois que a pessoa dona da conta
        entrar, com internet, e confirmar.
      </p>

      {falhou && (
        <p className="text-atencao" role="alert">
          Não deu para ler o que está guardado neste aparelho. Recarregue a
          página.
        </p>
      )}

      {guardadas.length > 0 && (
        <section
          aria-label="Inspeções guardadas neste aparelho"
          className="grid grid-cols-1 gap-2 rounded-cartao border border-linha bg-atencao-suave px-cartao py-4"
        >
          <output className="font-semibold text-atencao">
            {conta(
              guardadas.length,
              "inspeção guardada neste aparelho, ainda não enviada",
              "inspeções guardadas neste aparelho, ainda não enviadas",
            )}
            .
          </output>
          {/* Esta página não sabe se há internet (o navegador diz que há até
              com o servidor fora do ar): diz o que fazer, não o que há. */}
          <p className="text-atencao">
            Para enviar, abra a ronda com internet e entre com a conta que
            guardou o pavimento.
          </p>
          {rondasComFila.map((id) => (
            // Link comum, de propósito: a página de verdade vem do servidor.
            <a
              key={id}
              href={`/rondas/${id}`}
              className="link-sublinhado justify-self-start font-medium"
            >
              Abrir {nomeDe(id)} para enviar
            </a>
          ))}
        </section>
      )}

      {valem.length > 0 && (
        <ul className="divide-y divide-linha border-y border-linha">
          {valem.map((p) => (
            <li
              key={`${p.ronda.id}:${p.pavimento.id}`}
              className="grid grid-cols-1 gap-2 py-4"
            >
              <p className="font-semibold">
                {nomeDaRonda(p.ronda.tipo)} · {p.pavimento.nome}
              </p>
              <p className="text-texto-suave">
                {p.pavimento.edificacao} · guardado até {quando(p.valeAte)}
              </p>
              <Feitas pacote={p} fila={fila} />
              <Botao
                variante="secundario"
                className="justify-self-start"
                onClick={() => setAberto(p)}
              >
                <CloudOff className="size-5 shrink-0" aria-hidden="true" />
                Inspecionar sem sinal
              </Botao>
            </li>
          ))}
        </ul>
      )}

      {aberto && (
        <ModoSemSinal
          semSessao
          pacote={aberto}
          pavimento={aberto.pavimento.nome}
          fila={fila}
          usuarioId={marca.usuarioId}
          // Sem sessão a janela não fala de conexão; o valor não é usado.
          conectado={false}
          abreSemRede={abreSemRede}
          aoFechar={() => setAberto(undefined)}
        />
      )}
    </div>
  );
}

/** Quantas deste pavimento já estão na fila, e quantas esperam a dona. */
function Feitas({
  pacote,
  fila,
}: {
  pacote: PacoteDoPavimento;
  fila: NaFila[];
}) {
  const daqui = fila.filter(
    (i) =>
      i.rondaId === pacote.ronda.id &&
      i.pavimentoId === pacote.pavimento.id &&
      i.estado === "pendente",
  );
  if (daqui.length === 0) return null;
  const esperam = daqui.filter(esperaConfirmacao).length;
  return (
    <p>
      {conta(daqui.length, "guardada", "guardadas")} de{" "}
      {pacote.equipamentos.length}
      {esperam > 0 &&
        `, ${conta(esperam, "espera", "esperam")} a confirmação da dona da conta`}
      .
    </p>
  );
}
