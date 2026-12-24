import { type ReactNode, Suspense } from "react";
import { temAlertas } from "@/modulos/alertas/consulta";
import { podeVerAuditoria } from "@/modulos/auditoria/catalogo";
import { exigirContexto } from "@/modulos/identidade/sessao";
import { pode } from "@/modulos/organizacoes/pode";
import { tipoDePainel } from "@/modulos/painel/comece";
import { Simbolo } from "@/ui/marca";
import { ProvedorDeRecado } from "@/ui/recado";
import { BarraDoTopo } from "./barra-do-topo";
import { MenuDaConta } from "./menu-da-conta";
import { type ItemDeMenu, Navegacao } from "./navegacao";

// O que a barra e o menu lateral mostram. `exigirContexto` é guardado por
// requisição, então pedir duas vezes não consulta o banco duas vezes.
async function dadosDoMenu() {
  const { ator, organizacao, usuario, cargos } = await exigirContexto();

  // O menu só mostra o que a pessoa pode abrir. Isso é conforto, não
  // segurança: cada página confere a permissão de novo.
  const itens: ItemDeMenu[] = [
    { href: "/painel", rotulo: "Painel", icone: "painel" },
  ];
  // Só para quem cuida: o brigadista tem o que é dele no Painel.
  if (tipoDePainel(ator) === "cuida" && temAlertas(ator)) {
    itens.push({ href: "/alertas", rotulo: "Alertas", icone: "alertas" });
  }
  // O mesmo teste que a consulta da lista faz.
  if (pode(ator, "equipamentos.ver")) {
    itens.push({
      href: "/equipamentos",
      rotulo: "Equipamentos",
      icone: "equipamentos",
    });
  }
  if (pode(ator, "rondas.ver")) {
    itens.push({ href: "/rondas", rotulo: "Rondas", icone: "rondas" });
  }
  if (pode(ator, "nao_conformidades.ver")) {
    itens.push({
      href: "/nao-conformidades",
      rotulo: "Não-conformidades",
      icone: "nc",
    });
  }
  if (
    pode(ator, "brigada.ver") ||
    pode(ator, "brigada.cadastrar", {}) ||
    pode(ator, "empresa.convidar", {}) ||
    pode(ator, "empresa.atribuir", {}) ||
    pode(ator, "empresa.remover", {})
  ) {
    itens.push({ href: "/pessoas", rotulo: "Pessoas", icone: "pessoas" });
  }
  // Em qualquer alcance. Quem só lê chega por outras telas.
  if (pode(ator, "empresa.estrutura")) {
    itens.push({
      href: "/empresa/estrutura",
      rotulo: "Estrutura",
      icone: "estrutura",
    });
  }
  if (pode(ator, "empresa.cargos", {})) {
    itens.push({
      href: "/empresa/cargos",
      rotulo: "Cargos e permissões",
      icone: "cargos",
    });
  }
  if (podeVerAuditoria(ator)) {
    itens.push({
      href: "/empresa/auditoria",
      rotulo: "Auditoria",
      icone: "auditoria",
    });
  }

  return {
    itens,
    conta: {
      nome: usuario.nome,
      cargos: cargos.join(", ") || "Sem cargo",
      empresa: organizacao.nome,
    },
  };
}

async function Topo() {
  const { itens, conta } = await dadosDoMenu();
  return <BarraDoTopo itens={itens} {...conta} />;
}

async function Lateral() {
  const { itens, conta } = await dadosDoMenu();

  return (
    <>
      <div className="flex shrink-0 items-center gap-2 p-3">
        <Simbolo tamanho="medio" />
        <div className="min-w-0">
          <p
            title={conta.empresa}
            className="line-clamp-3 text-corpo font-semibold wrap-anywhere"
          >
            {conta.empresa}
          </p>
          <p className="text-corpo text-texto-suave">Controle de Brigada</p>
        </div>
      </div>

      <Navegacao itens={itens} />

      <div className="shrink-0 border-t border-linha p-3">
        <MenuDaConta {...conta} />
      </div>
    </>
  );
}

function TopoCarregando() {
  return (
    <div
      className="flex min-h-barra animate-pulse items-center gap-3 py-1"
      aria-hidden="true"
    >
      <div className="size-toque shrink-0 lg:size-controle" />
      <div className="h-4 w-32 min-w-0 rounded bg-linha" />
      <div className="ml-auto flex size-toque shrink-0 items-center justify-center">
        <div className="size-9 rounded-full bg-linha" />
      </div>
    </div>
  );
}

function LateralCarregando() {
  return (
    <div className="animate-pulse p-3" aria-hidden="true">
      <div className="flex items-center gap-2">
        <Simbolo tamanho="medio" className="opacity-40" />
        {/* Duas linhas de 24 px, como o cabeçalho de verdade. */}
        <div className="grid gap-2 py-1">
          <div className="h-4 w-28 rounded bg-linha" />
          <div className="h-4 w-36 rounded bg-linha" />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-1 py-3">
        <div className="min-h-controle rounded-controle bg-linha/70" />
        <div className="min-h-controle rounded-controle bg-linha/40" />
      </div>
    </div>
  );
}

export default function LayoutDoApp({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[var(--spacing-lateral)_minmax(0,1fr)]">
      <header
        data-moldura="topo"
        className="sticky top-0 z-20 border-b border-linha bg-fundo-recuo px-pagina pt-[env(safe-area-inset-top)] max-[20rem]:static lg:hidden"
      >
        <Suspense fallback={<TopoCarregando />}>
          <Topo />
        </Suspense>
      </header>

      <aside className="sticky top-0 hidden h-dvh min-w-0 flex-col border-r border-linha bg-fundo-recuo pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] lg:flex">
        <Suspense fallback={<LateralCarregando />}>
          <Lateral />
        </Suspense>
      </aside>

      <main
        data-moldura="conteudo"
        className="min-w-0 flex-1 px-pagina pt-topo pb-[calc(var(--margem-topo)+env(safe-area-inset-bottom))]"
      >
        <ProvedorDeRecado>{children}</ProvedorDeRecado>
      </main>
    </div>
  );
}
