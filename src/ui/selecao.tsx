"use client";

import { Flex, Select } from "@radix-ui/themes";
import {
  type ChangeEvent,
  Children,
  type ComponentProps,
  Fragment,
  isValidElement,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn } from "./cn";
import { naoAbrirTravado, useTravado } from "./travavel";

type Opcao = { valor: string; rotulo: string; travada?: boolean };
type Grupo = { rotulo?: string; opcoes: Opcao[] };

// O Select do Radix não aceita item com valor vazio (ele reserva o vazio
// para "nada escolhido"), e os nossos "Todas" e "Escolha…" têm valor "".
// Por dentro o vazio viaja com este nome; por fora continua "".
const VAZIO = "__vazio__";
const paraDentro = (v: string) => (v === "" ? VAZIO : v);
const paraFora = (v: string) => (v === VAZIO ? "" : v);
// A opção em branco que abre o `<select>` de espera (ver `lendo`, na
// `Selecao`): sem ela o navegador mostraria a primeira opção quando o valor
// não está entre as opções, e "Todos" com o filtro valendo seria mentira.
const NENHUMA = "__nenhuma__";

const textoDe = (filhos: ReactNode): string =>
  Children.toArray(filhos)
    .filter((f) => typeof f === "string" || typeof f === "number")
    .join("");

const EM_DESENVOLVIMENTO = process.env.NODE_ENV !== "production";

/**
 * Lê os `<option>` e `<optgroup>` que a tela escreve, como num `<select>`.
 * `comComponente` diz que entre os filhos há um componente (`<OpcoesDeCargo
 * />`): o que ele vai desenhar ainda não existe aqui, então não dá para ler;
 * a `Selecao` desenha esses filhos num `<select>` escondido e lê de lá.
 */
function lerOpcoes(filhos: ReactNode): {
  grupos: Grupo[];
  comComponente: boolean;
} {
  const grupos: Grupo[] = [];
  let comComponente = false;
  let solto: Grupo | null = null;
  const andar = (nos: ReactNode, grupo: Grupo | null) => {
    Children.forEach(nos, (no) => {
      if (!isValidElement(no)) return;
      const p = no.props as {
        children?: ReactNode;
        value?: string | number;
        label?: string;
        disabled?: boolean;
      };
      if (no.type === Fragment) {
        andar(p.children, grupo);
      } else if (no.type === "optgroup") {
        const novo: Grupo = { rotulo: p.label, opcoes: [] };
        grupos.push(novo);
        solto = null;
        andar(p.children, novo);
      } else if (no.type === "option") {
        let alvo = grupo ?? solto;
        if (!alvo) {
          alvo = { opcoes: [] };
          solto = alvo;
          grupos.push(alvo);
        }
        const rotulo = textoDe(p.children);
        alvo.opcoes.push({
          valor: String(p.value ?? rotulo),
          rotulo,
          travada: p.disabled,
        });
      } else if (typeof no.type !== "string") {
        comComponente = true;
      } else if (EM_DESENVOLVIMENTO) {
        // Um `<div>` ou outra etiqueta dentro do seletor não vira opção.
        console.error(
          `Selecao: <${no.type}> não é opção. Os filhos têm de ser <option>, <optgroup> ou um componente que os desenhe.`,
        );
      }
    });
  };
  andar(filhos, null);
  return { grupos, comComponente };
}

/** O mesmo que `lerOpcoes`, mas de um `<select>` já desenhado na página. */
function lerDoSelect(select: HTMLSelectElement): Grupo[] {
  const grupos: Grupo[] = [];
  let solto: Grupo | null = null;
  const opcao = (o: HTMLOptionElement): Opcao => ({
    valor: o.value,
    rotulo: o.text,
    travada: o.disabled || undefined,
  });
  for (const filho of select.children) {
    if (filho instanceof HTMLOptGroupElement) {
      solto = null;
      grupos.push({
        rotulo: filho.label,
        opcoes: [...filho.querySelectorAll("option")].map(opcao),
      });
    } else if (filho instanceof HTMLOptionElement) {
      if (!solto) {
        solto = { opcoes: [] };
        grupos.push(solto);
      }
      solto.opcoes.push(opcao(filho));
    }
  }
  return grupos;
}

/**
 * Seletor com rótulo e erro. Por fora é o mesmo de sempre: a tela escreve
 * `<option>` (e `<optgroup>`), passa `value` e recebe `onChange` com
 * `e.target.value`, e o `name` vai no formulário. Por dentro é o `Select` do
 * Radix Themes, com a mesma lista no computador e no celular.
 *
 * `semRotulo` é para a barra de filtros de uma lista, onde os controles vão
 * lado a lado sem rótulo em cima: o rótulo deixa de aparecer e passa a ser o
 * nome do seletor para quem não vê (`aria-label`).
 */
export function Selecao({
  rotulo,
  erro,
  children,
  value,
  defaultValue,
  onChange,
  name,
  form,
  disabled,
  required,
  className,
  semRotulo = false,
  ...resto
}: Omit<ComponentProps<"select">, "id" | "multiple" | "size"> & {
  rotulo: string;
  erro?: string;
  semRotulo?: boolean;
}) {
  const id = useId();
  // Dentro de uma `Travavel` travada o seletor se trava sozinho: o Radix não
  // olha o `<fieldset disabled>` em volta.
  const travado = useTravado();
  const lidas = lerOpcoes(children);
  // Quando há componente entre os filhos, as opções saem do `<select>`
  // escondido lá embaixo, depois de desenhado (antes de a tela pintar). Vale
  // para qualquer filho que acabe desenhando `<option>`: a tela não precisa
  // saber como a peça é por dentro.
  const escondido = useRef<HTMLSelectElement>(null);
  const [desenhadas, setDesenhadas] = useState<Grupo[] | null>(null);
  // Sem lista de dependências de propósito: relê a cada desenho, porque as
  // opções do componente podem mudar sem que a `Selecao` saiba.
  useLayoutEffect(() => {
    if (!lidas.comComponente || !escondido.current) return;
    const novas = lerDoSelect(escondido.current);
    if (JSON.stringify(novas) !== JSON.stringify(desenhadas)) {
      setDesenhadas(novas);
    }
    if (EM_DESENVOLVIMENTO && novas.every((g) => g.opcoes.length === 0)) {
      console.error(
        `Selecao "${rotulo}": o componente passado como filho não desenhou nenhum <option>; o seletor fica vazio.`,
      );
    }
  });
  const grupos = lidas.comComponente
    ? (desenhadas ?? lidas.grupos)
    : lidas.grupos;
  const todas = grupos.flatMap((g) => g.opcoes);
  const [interno, setInterno] = useState(() =>
    String(defaultValue ?? todas[0]?.valor ?? ""),
  );
  const atual = value === undefined ? interno : String(value);
  const escolhida = todas.find((o) => o.valor === atual);
  // O valor veio de fora (do endereço, de um registro antigo) e não está
  // entre as opções: um cargo excluído, um prédio que a pessoa não alcança.
  // Em branco pareceria defeito, e "Todos" seria mentira (o filtro está
  // valendo). Dizemos só que a opção não está disponível, sem o nome do que a
  // pessoa não pode ver. Enquanto as opções de um componente ainda não foram
  // lidas não dá para saber, e não se diz nada.
  const lendo = lidas.comComponente && desenhadas === null;
  const indisponivel = atual !== "" && !escolhida && !lendo;

  return (
    // `relative`: o Radix põe ao lado do botão um <select> escondido, de 1 px
    // e `absolute`, para o formulário. Sem um bloco posicionado por perto ele
    // se prendia à janela inteira: não rolava com o miolo e contava como
    // conteúdo além do pé da folha (116 px no Novo aviso com letra de 20).
    <Flex direction="column" gap="2" minWidth="0" position="relative">
      {!semRotulo && (
        <label htmlFor={id} className="text-corpo font-medium">
          {rotulo}
        </label>
      )}
      <Select.Root
        size="3"
        // Com o vazio o Radix mostra o texto de `placeholder`.
        value={indisponivel ? "" : paraDentro(atual)}
        disabled={disabled || travado}
        required={required}
        onValueChange={(v) => {
          const novo = paraFora(v);
          if (value === undefined) setInterno(novo);
          // Só o que as telas leem de um `change`: o valor e o nome.
          const alvo = { value: novo, name: name ?? "" };
          onChange?.({
            target: alvo,
            currentTarget: alvo,
          } as ChangeEvent<HTMLSelectElement>);
        }}
      >
        <Select.Trigger
          id={id}
          aria-label={semRotulo ? rotulo : undefined}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          aria-required={required || undefined}
          // O valor que não cabe termina em reticências; o nome inteiro fica
          // na dica.
          title={escolhida?.rotulo}
          placeholder={indisponivel ? "Opção indisponível" : undefined}
          className={cn("w-full", className)}
          // Para o `<fieldset disabled>` escrito à mão, que não avisa por
          // contexto.
          onPointerDown={naoAbrirTravado}
          {...(resto as ComponentProps<typeof Select.Trigger>)}
        >
          {/* O texto da caixa vai escrito aqui, e não deixado para o Radix:
              ele só copia o texto do item escolhido depois que a página
              carrega no navegador, e até lá a caixa vinha vazia do servidor.
              Com o texto como filho, ele já vem no HTML e nada pisca. É o
              mesmo texto do item, então carregado fica igual. */}
          {lendo ? (
            // Opções vindas de um componente: no servidor ainda não dá para
            // saber o texto de cada uma (só se lê depois de desenhadas). Um
            // `<select>` comum, sem moldura, já vem do servidor mostrando a
            // opção escolhida; é ele que aparece até a página carregar, e
            // sai antes da primeira pintura, quando as opções são lidas.
            // `inert`: é só o texto, não recebe foco nem clique nem é lido
            // como um segundo seletor. `field-sizing: content`: ocupa a
            // largura da opção escolhida, como o texto que vem depois, e não
            // a da opção mais comprida da lista; sem isso a caixa que se
            // ajusta ao conteúdo mudaria de largura ao carregar.
            <select
              inert
              aria-hidden="true"
              tabIndex={-1}
              defaultValue={atual}
              className="m-0 max-w-full appearance-none text-ellipsis border-0 bg-transparent p-0 align-top opacity-100 outline-none [color:inherit] [cursor:inherit] [field-sizing:content] [font:inherit] [letter-spacing:inherit]"
            >
              <option value={NENHUMA} />
              {children}
            </select>
          ) : (
            escolhida?.rotulo
          )}
        </Select.Trigger>
        <Select.Content
          position="popper"
          className="max-w-[min(40rem,calc(100vw-2rem))]"
        >
          {grupos.map((g, i) =>
            g.rotulo ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: a ordem dos grupos é fixa
              <Select.Group key={i}>
                <Select.Label>{g.rotulo}</Select.Label>
                {g.opcoes.map((o) => (
                  <Select.Item
                    key={o.valor}
                    value={paraDentro(o.valor)}
                    disabled={o.travada}
                  >
                    {o.rotulo}
                  </Select.Item>
                ))}
              </Select.Group>
            ) : (
              g.opcoes.map((o) => (
                <Select.Item
                  key={o.valor}
                  value={paraDentro(o.valor)}
                  disabled={o.travada}
                >
                  {o.rotulo}
                </Select.Item>
              ))
            ),
          )}
        </Select.Content>
      </Select.Root>
      {/* Só para ler as opções que um componente desenha (ver acima): não
          aparece, não recebe foco e não vai no formulário. */}
      {lidas.comComponente && (
        <select
          ref={escondido}
          hidden
          aria-hidden="true"
          tabIndex={-1}
          disabled
        >
          {children}
        </select>
      )}
      {/* O valor de verdade (com o vazio de volta a "") vai no formulário. */}
      {name && <input type="hidden" name={name} form={form} value={atual} />}
      {erro && (
        <p id={`${id}-erro`} className="text-leitura text-vencido">
          {erro}
        </p>
      )}
    </Flex>
  );
}
