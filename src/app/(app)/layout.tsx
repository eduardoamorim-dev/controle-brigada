import { unstable_rethrow } from "next/navigation";
import { cache, type ReactNode, Suspense } from "react";
import { contarAlertas, temAlertas } from "@/modulos/alertas/consulta";
import { temAtasParaVer } from "@/modulos/atas/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { tipoDePainel } from "@/modulos/painel/comece";
import { chaveLocalDe } from "@/modulos/rondas/pacote";
import { temTreinamentosParaVer } from "@/modulos/treinamentos/consulta";
import { ProvedorDeDicas } from "@/ui/dica";
import { Simbolo } from "@/ui/marca";
import { ProvedorDoMenu } from "@/ui/menu-do-app";
import { ProvedorDeRecado } from "@/ui/recado";
import { BarraDoApp, PularParaOConteudo, Sino } from "./barra-do-app";
import { FocoAVista } from "./foco-a-vista";
import { gruposDoMenu } from "./itens-do-menu";
import { MenuDaConta, ProvedorDaSaida } from "./menu-da-conta";
import { avisosPorLer } from "./mural/por-ler";
import { BarraDeBaixo, Empresa, Navegacao, RegistrarMenu } from "./navegacao";
import { resumoDosCargos } from "./pessoas/lugar";
import { AvisoDaFila } from "./rondas/sem-sinal/aviso-da-fila";

/**
 * Uma leitura do menu que falha não derruba a página: o menu fica com o que
 * `semIsso` diz (o item some, o número zera) e o resto continua. A página do
 * item confere o acesso de novo por conta própria.
 */
function comRede<T>(parte: string, leitura: Promise<T>, semIsso: T) {
  return leitura.catch((e) => {
    // Redirecionamento e "não encontrado" do Next seguem o caminho deles.
    unstable_rethrow(e);
    // Registra o tipo, sem a mensagem.
    const tipo = e instanceof Error ? e.name : "desconhecido";
    console.error(`[menu] ${parte} não carregou (${tipo})`);
    return semIsso;
  });
}

// Guardado por requisição: as três partes do menu pedem o mesmo, e o banco é
// consultado uma vez.
const dadosDoMenu = cache(async () => {
  const { ator, organizacao, usuario, cargosComLugar } = await exigirContexto();
  const [temTreinamentos, temAtas, porLer] = await Promise.all([
    comRede("treinamentos", temTreinamentosParaVer(ator), false),
    comRede("atas", temAtasParaVer(ator), false),
    // O número é um extra: se a conta falhar, o menu continua.
    comRede(
      "avisos",
      avisosPorLer().then((n) => n.total),
      0,
    ),
  ]);
  return {
    // Só para separar, neste aparelho, o que é desta conta (ronda sem sinal).
    aparelho: { chaveLocal: chaveLocalDe(ator), usuarioId: ator.usuarioId },
    grupos: gruposDoMenu(ator, temTreinamentos, temAtas, porLer),
    // Quem vê o "Ler QR" na barra de baixo do celular: quem já o vê hoje no
    // cabeçalho de Equipamentos (equipamentos/page.tsx, que abre com
    // `equipamentos.ver`) ou de Rondas (rondas/page.tsx, com `rondas.ver`).
    // É conforto, como o menu, e não segurança: a leitura roda no servidor
    // com a sessão de quem leu (modulos/etiquetas/acoes).
    leQr: pode(ator, "equipamentos.ver") || pode(ator, "rondas.ver"),
    // O sino da barra de cima: quem cuida e tem alertas.
    sino: tipoDePainel(ator) === "cuida" && temAlertas(ator),
    conta: {
      nome: usuario.nome,
      cargos: resumoDosCargos(cargosComLugar) || "Sem cargo",
      empresa: organizacao.nome,
    },
  };
});

async function Menu() {
  const { grupos, conta } = await dadosDoMenu();
  return (
    // O provedor das dicas vem junto do menu: ele é desenhado duas vezes, no
    // menu lateral e na gaveta do celular, e as dicas precisam dele nas duas.
    <ProvedorDeDicas>
      <Navegacao grupos={grupos} />
      {/* Só no computador: na gaveta não há conta, ela está na barra. */}
      <div className="shrink-0 p-4 max-lg:hidden [@media(height<54rem)]:py-1 recolhido:px-2">
        <MenuDaConta {...conta} />
      </div>
    </ProvedorDeDicas>
  );
}

/** Os atalhos do pé, no celular: saem do mesmo menu, já filtrado. */
async function Atalhos() {
  const { grupos, leQr } = await dadosDoMenu();
  return <BarraDeBaixo grupos={grupos} leQr={leQr} />;
}

/** As inspeções feitas sem sinal que este aparelho ainda guarda. */
async function Fila() {
  const { aparelho } = await dadosDoMenu();
  return <AvisoDaFila {...aparelho} />;
}

async function Alertas() {
  const { sino } = await dadosDoMenu();
  // O sino aparece já; o número chega quando a contagem terminar.
  return sino ? (
    <Suspense fallback={<Sino />}>
      <SinoContado />
    </Suspense>
  ) : null;
}

/** O único lugar que conta: há um sino só, o da barra, em todas as larguras. */
async function SinoContado() {
  const { ator } = await exigirContexto();
  return <Sino quantos={await contarAlertas(ator)} />;
}

async function ContaDaBarra() {
  const { conta } = await dadosDoMenu();
  return <MenuDaConta {...conta} naBarra />;
}

async function NomeDaEmpresa() {
  const { conta } = await dadosDoMenu();
  return <Empresa nome={conta.empresa} />;
}

async function Resumo() {
  const { grupos, conta } = await dadosDoMenu();
  return (
    <RegistrarMenu
      empresa={conta.empresa}
      itens={grupos.flatMap((g) =>
        g.itens.map(({ href, rotulo }) => ({ href, rotulo })),
      )}
    />
  );
}

function EmpresaCarregando() {
  return (
    <div
      className="flex h-10 animate-pulse items-center gap-3 px-2 recolhido:justify-center recolhido:px-0"
      aria-hidden="true"
    >
      <Simbolo tamanho="pequeno" className="-mx-0.5 opacity-40" />
      <div className="h-4 w-28 rounded bg-borda recolhido:hidden" />
    </div>
  );
}

function MenuCarregando() {
  return (
    <div
      className="grid animate-pulse grid-cols-1 gap-0.5 p-4"
      aria-hidden="true"
    >
      <div className="h-10 rounded-controle bg-borda/70" />
      <div className="h-10 rounded-controle bg-borda/40" />
    </div>
  );
}

const empresa = (
  <Suspense fallback={<EmpresaCarregando />}>
    <NomeDaEmpresa />
  </Suspense>
);
const menu = (
  <Suspense fallback={<MenuCarregando />}>
    <Menu />
  </Suspense>
);

export default function LayoutDoApp({ children }: { children: ReactNode }) {
  return (
    <ProvedorDaSaida>
      <ProvedorDoMenu titulo={empresa} gaveta={menu}>
        {/* A casca: menu lateral de 256 (56 recolhido) no computador, e a
            página na largura toda que sobra, sem teto. Quem rola é a janela:
            o cabeçalho preso, a barra de ações e a impressão contam com isso. */}
        <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[var(--spacing-lateral)_minmax(0,1fr)] print:block">
          <PularParaOConteudo />
          <FocoAVista />
          <aside
            data-lateral
            className="sticky top-0 z-[16] hidden h-dvh min-w-0 flex-col bg-casca pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] print:hidden lg:flex"
          >
            {/* A faixa da empresa tem a altura da barra, para o nome ficar na
                linha dos controles dela. Sem linha embaixo: o que separa é o
                espaço. */}
            <div className="flex h-[calc(var(--altura-barra)+1px)] shrink-0 items-center px-4 pt-px recolhido:px-2 *:min-w-0 *:flex-1">
              {empresa}
            </div>
            {menu}
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <BarraDoApp
              conta={
                <Suspense fallback={<span className="size-toque" />}>
                  <ContaDaBarra />
                </Suspense>
              }
            >
              <Suspense fallback={<span className="size-toque lg:size-9" />}>
                <Alertas />
              </Suspense>
            </BarraDoApp>
            {/* O painel e a moldura dele, na mesma célula. A janela continua
                sendo quem rola; a moldura fica parada, desenha o contorno e
                cobre os quatro cantos com o cinza, sem receber clique. Em
                janela baixa a barra rola junto, e o contorno é o do painel. */}
            <div className="grid min-w-0 flex-1 grid-cols-1 *:[grid-area:1/1]">
              <main
                data-moldura="conteudo"
                id="conteudo"
                tabIndex={-1}
                // Sem `overflow`: quebraria o que é preso dentro do painel.
                className="min-w-0 flex-1 px-pagina pt-topo pb-[calc(var(--margem-topo)+env(safe-area-inset-bottom))] lg:mr-2 lg:mb-2 lg:rounded-xl lg:border lg:border-borda lg:bg-tela lg:[@media(height>=34rem)]:border-transparent print:m-0 print:border-0"
              >
                <ProvedorDeRecado>
                  <Suspense>
                    <Fila />
                  </Suspense>
                  {children}
                </ProvedorDeRecado>
              </main>
              <div
                data-moldura-do-painel
                aria-hidden="true"
                className="pointer-events-none z-[15] mr-2 hidden h-[calc(100dvh-var(--altura-barra)-1px-env(safe-area-inset-top)-0.5rem)] self-start rounded-xl border border-borda shadow-[0_0_0_8px_var(--casca)] lg:[@media(height>=34rem)]:sticky lg:[@media(height>=34rem)]:top-[calc(var(--altura-barra)+1px+env(safe-area-inset-top))] lg:[@media(height>=34rem)]:block print:!hidden"
              />
            </div>
          </div>
          {/* No celular, a barra de baixo. É o último filho da coluna e fica
              presa no pé; de 768 para cima não existe. */}
          <Suspense>
            <Atalhos />
          </Suspense>
        </div>
        <Suspense>
          <Resumo />
        </Suspense>
      </ProvedorDoMenu>
    </ProvedorDaSaida>
  );
}
