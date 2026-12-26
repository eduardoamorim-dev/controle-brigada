"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cpfValido } from "@/modulos/identidade/cpf";
import {
  convidarPessoa,
  criarAcessoPorCpf,
} from "@/modulos/organizacoes/acoes";
import type { LugaresParaCargo } from "@/modulos/organizacoes/lugares";
import { AvisoDeErro } from "@/ui/aviso";
import { BarraDeAcoes } from "@/ui/barra-de-acoes";
import { Botao } from "@/ui/botao";
import { CabecalhoDaPagina } from "@/ui/cabecalho-da-pagina";
import { Campo } from "@/ui/campo";
import { classesDoBotao } from "@/ui/classes-botao";
import { Escolha } from "@/ui/escolha";
import { marcarNovo } from "@/ui/item-novo";
import { usePerguntaAoSair } from "@/ui/pergunta-ao-sair";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEnvio } from "../../use-envio";
import {
  camposDoLugar,
  ESCOLHA_ONDE,
  lugarEfetivo,
  podeEmAlgum,
} from "../lugar";
import { mascaraDeCpf } from "../mascara-de-cpf";
import { OndeVale } from "../onde-vale";
import { SenhaProvisoria } from "../senha-provisoria";
import type { CargoDaTela } from "../tipos";

type Caminho = "email" | "cpf";
type Props = {
  email: boolean;
  cpf: boolean;
  /** Só o Master vê e entrega a senha provisória de quem entra com CPF. */
  master: boolean;
  cargos: CargoDaTela[];
  lugares: LugaresParaCargo;
};

const VOLTAR = { href: "/pessoas", rotulo: "Pessoas" };

export function FormularioDePessoa(props: Props) {
  // "Adicionar outra pessoa" recomeça o formulário sem trocar de página.
  const [vez, setVez] = useState(0);
  return <Formulario key={vez} {...props} outra={() => setVez((v) => v + 1)} />;
}

function Formulario({
  email: podeEmail,
  cpf: podeCpf,
  master,
  cargos,
  lugares,
  outra,
}: Props & { outra: () => void }) {
  const router = useRouter();
  const recado = useRecado();
  const formulario = useRef<HTMLFormElement>(null);
  const [caminho, setCaminho] = useState<Caminho | null>(
    podeEmail && podeCpf ? null : podeEmail ? "email" : "cpf",
  );
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [cargoId, setCargoId] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [escolhido, setEscolhido] = useState("");
  const cargo = cargos.find((c) => c.id === cargoId);
  const lugar = lugarEfetivo(cargo, lugares, escolhido);

  const sair = usePerguntaAoSair(
    [nome, email, cpf, cargoId].some(Boolean),
    VOLTAR.href,
  );

  const convite = useEnvio(convidarPessoa, (r) => {
    recado(r.aviso ?? "Convite criado.");
    router.push("/pessoas");
  });
  const acesso = useEnvio(criarAcessoPorCpf, (r) => {
    if ("id" in r) marcarNovo(String(r.id));
  });
  const envio = caminho === "cpf" ? acesso : convite;
  const doServidor = envio.estado.campos ?? {};
  const erro = (campo: string) => erros[campo] ?? doServidor[campo];

  // biome-ignore lint/correctness/useExhaustiveDependencies: cada recusa nova leva o foco de volta ao campo
  useEffect(() => {
    formulario.current
      ?.querySelector<HTMLElement>("[aria-invalid=true]")
      ?.focus();
  }, [envio.estado, erros]);

  function enviar() {
    const novos: Record<string, string> = {};
    if (nome.trim().length < 2) novos.nome = "Informe o nome da pessoa.";
    if (caminho === "email" && !/^\S+@\S+\.\S+$/.test(email.trim())) {
      novos.email = "Informe um e-mail válido.";
    }
    if (caminho === "cpf" && !cpfValido(cpf)) {
      novos.cpf = "Confira o CPF: algum número está errado.";
    }
    if (cargos.length > 0 && !cargoId) novos.cargoId = "Escolha um cargo.";
    if (cargo && !lugar.chave) novos.onde = ESCOLHA_ONDE;
    setErros(novos);
    if (Object.keys(novos).length > 0 || !formulario.current) return;
    envio.enviar(new FormData(formulario.current));
  }

  const { senha } = acesso.estado;
  if (senha) {
    return (
      <>
        <CabecalhoDaPagina
          semSaida
          titulo={`O acesso de ${nome.trim().split(/\s+/)[0]} está pronto`}
        />
        <div className="mt-6 grid max-w-formulario grid-cols-1 gap-6">
          <p className="text-corpo">
            Entregue esta senha à própria pessoa, em particular.
          </p>
          <SenhaProvisoria senha={senha} />
          <div className="grid grid-cols-1 gap-3 md:flex">
            <Link
              href="/pessoas"
              className={classesDoBotao({ tamanho: "grande" })}
            >
              Já anotei a senha
            </Link>
            <Botao variante="secundario" tamanho="grande" onClick={outra}>
              Adicionar outra pessoa
            </Botao>
          </div>
        </div>
      </>
    );
  }

  // Cadastrou e a senha não voltou: quem cadastrou não é Master.
  if ("id" in acesso.estado && acesso.estado.id) {
    return (
      <>
        <CabecalhoDaPagina
          semSaida
          titulo={`O cadastro de ${nome.trim().split(/\s+/)[0]} está feito`}
        />
        <div className="mt-6 grid max-w-formulario grid-cols-1 gap-6">
          <p className="text-corpo">
            Falta a senha. Peça ao Master para gerar a senha provisória e
            entregar à pessoa. Até lá, ela não consegue entrar.
          </p>
          <div className="grid grid-cols-1 gap-3 md:flex">
            <Link
              href="/pessoas"
              className={classesDoBotao({ tamanho: "grande" })}
            >
              Ver pessoas
            </Link>
            <Botao variante="secundario" tamanho="grande" onClick={outra}>
              Adicionar outra pessoa
            </Botao>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <CabecalhoDaPagina
        titulo="Adicionar pessoa"
        caminho={[{ ...VOLTAR, aoNavegar: sair.segurar }]}
      />
      <form
        ref={formulario}
        noValidate
        className="mt-secao grid grid-cols-1 gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          enviar();
        }}
      >
        {podeEmail && podeCpf && (
          <Escolha<Caminho>
            rotulo="Como a pessoa vai entrar?"
            valor={caminho}
            aoMudar={(v) => {
              setCaminho(v);
              setErros({});
              convite.limpar();
              acesso.limpar();
            }}
            opcoes={[
              {
                valor: "email",
                titulo: "Com e-mail",
                texto: "Enviamos um convite e a pessoa cria a própria senha.",
              },
              {
                valor: "cpf",
                titulo: "Com CPF",
                texto: master
                  ? "Para quem não tem e-mail. Você entrega uma senha provisória, e ela troca no primeiro acesso."
                  : "Para quem não tem e-mail. Depois o Master gera a senha provisória e entrega à pessoa.",
              },
            ]}
          />
        )}

        {caminho && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="grid grid-cols-1 gap-6"
          >
            <div className="grid grid-cols-1 gap-5 max-w-formulario md:grid-cols-2">
              <Campo
                rotulo="Nome completo"
                name="nome"
                maxLength={120}
                autoComplete="off"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                erro={erro("nome")}
              />
              {caminho === "email" ? (
                <Campo
                  rotulo="E-mail"
                  name="email"
                  type="email"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  ajuda="Se a pessoa já entra com CPF, não envie convite."
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  erro={erro("email")}
                />
              ) : (
                <Campo
                  rotulo="CPF"
                  name="cpf"
                  inputMode="numeric"
                  autoComplete="off"
                  ajuda="A pessoa vai entrar com este número."
                  value={cpf}
                  onChange={(e) => setCpf(mascaraDeCpf(e.target.value))}
                  erro={erro("cpf")}
                />
              )}
              {cargos.length > 0 && (
                <Selecao
                  rotulo="Cargo"
                  name="cargoId"
                  value={cargoId}
                  onChange={(e) => setCargoId(e.target.value)}
                  erro={erro("cargoId")}
                >
                  <option value="" disabled>
                    Escolha um cargo
                  </option>
                  {cargos.map((c) => (
                    <option
                      key={c.id}
                      value={c.id}
                      disabled={!podeEmAlgum(c.ondePosso)}
                    >
                      {c.nome}
                      {!podeEmAlgum(c.ondePosso) &&
                        " (tem permissões que você não tem)"}
                    </option>
                  ))}
                </Selecao>
              )}
              {cargo && lugar.mostra && (
                <OndeVale
                  cargo={cargo}
                  lugares={lugares}
                  valor={lugar.chave}
                  aoMudar={setEscolhido}
                  erro={lugar.chave ? doServidor.onde : erros.onde}
                />
              )}
              {cargo &&
                Object.entries(camposDoLugar(lugar.chave)).map(
                  ([campo, valor]) => (
                    <input
                      key={campo}
                      type="hidden"
                      name={campo}
                      value={valor}
                    />
                  ),
                )}
            </div>
            <BarraDeAcoes
              aviso={
                <AvisoDeErro
                  mensagem={envio.estado.erro}
                  resposta={envio.estado}
                />
              }
            >
              <Link
                href="/pessoas"
                onNavigate={sair.segurar}
                className={classesDoBotao({
                  variante: "secundario",
                  tamanho: "grande",
                })}
              >
                Cancelar
              </Link>
              <Botao type="submit" tamanho="grande" carregando={envio.enviando}>
                {caminho === "email" ? "Enviar convite" : "Criar acesso"}
              </Botao>
            </BarraDeAcoes>
          </motion.div>
        )}
      </form>
      {sair.pergunta}
    </>
  );
}
