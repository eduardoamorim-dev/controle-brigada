import { unstable_rethrow } from "next/navigation";
import { cache, type ReactNode, Suspense } from "react";
import { temAtasParaVer } from "@/modulos/atas/consulta";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { chaveLocalDe } from "@/modulos/rondas/pacote";
import { temTreinamentosParaVer } from "@/modulos/treinamentos/consulta";
import { ProvedorDeDicas } from "@/ui/dica";
import { Simbolo } from "@/ui/marca";
import { ProvedorDoMenu } from "@/ui/menu-do-app";
import { ProvedorDeRecado } from "@/ui/recado";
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
      <div className="shrink-0 border-t border-borda p-2">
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
      className="flex h-12 animate-pulse items-center gap-2 px-2 recolhido:justify-center recolhido:px-0"
      aria-hidden="true"
    >
      <Simbolo tamanho="medio" className="opacity-40" />
      <div className="h-4 w-28 rounded bg-borda recolhido:hidden" />
    </div>
  );
}

function MenuCarregando() {
  return (
    <div
      className="grid animate-pulse grid-cols-1 gap-1 p-2"
      aria-hidden="true"
    >
      <div className="h-8 rounded-controle bg-borda/70" />
      <div className="h-8 rounded-controle bg-borda/40" />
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
        <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[var(--spacing-lateral)_minmax(0,1fr)]">
          <aside
            data-lateral
            className="sticky top-0 hidden h-dvh min-w-0 flex-col border-r border-borda bg-recuado pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:flex"
          >
            <div className="shrink-0 p-2">{empresa}</div>
            {menu}
          </aside>

          <main
            data-moldura="conteudo"
            className="min-w-0 flex-1 px-pagina pt-topo pb-[calc(var(--margem-topo)+env(safe-area-inset-bottom))]"
          >
            <ProvedorDeRecado>
              <Suspense>
                <Fila />
              </Suspense>
              {children}
            </ProvedorDeRecado>
          </main>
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
