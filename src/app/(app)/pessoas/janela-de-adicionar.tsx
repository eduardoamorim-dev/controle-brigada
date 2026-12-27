"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cpfValido } from "@/modulos/identidade/cpf";
import {
  convidarPessoa,
  criarAcessoPorCpf,
} from "@/modulos/organizacoes/acoes";
import type { LugaresParaCargo } from "@/modulos/organizacoes/lugares";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { BotoesDoDialogo, Dialogo } from "@/ui/dialogo";
import { Escolha } from "@/ui/escolha";
import { marcarNovo } from "@/ui/item-novo";
import { useRecado } from "@/ui/recado";
import { Selecao } from "@/ui/selecao";
import { useEnvio } from "../use-envio";
import {
  camposDoLugar,
  ESCOLHA_ONDE,
  lugarEfetivo,
  podeEmAlgum,
} from "./lugar";
import { mascaraDeCpf } from "./mascara-de-cpf";
import { OndeVale } from "./onde-vale";
import { SenhaProvisoria } from "./senha-provisoria";
import type { CargoDaTela } from "./tipos";

type Caminho = "email" | "cpf";

export type DadosParaAdicionar = {
  /** Pode convidar por e-mail. */
  email: boolean;
  /** Pode cadastrar por CPF. */
  cpf: boolean;
  /** Só o Master vê e entrega a senha provisória de quem entra com CPF. */
  master: boolean;
  cargos: CargoDaTela[];
  lugares: LugaresParaCargo;
};

type Props = DadosParaAdicionar & {
  aberta: boolean;
  /** Fecha a janela. `mudou` diz que alguém entrou: a lista precisa reler. */
  aoFechar: (mudou: boolean) => void;
  devolverFocoA?: HTMLElement | null;
};

/**
 * Adicionar uma pessoa, em janela por cima da lista. As regras são as da
 * página antiga: convite por e-mail ou acesso por CPF, conforme o que quem
 * adiciona pode; a senha provisória só aparece para o Master, e uma vez só.
 * Várias de uma vez continua em página própria (a tabela de conferência e a
 * folha de senhas para imprimir não cabem numa janela).
 */
export function JanelaDeAdicionar(props: Props) {
  // "Adicionar outra pessoa" recomeça o formulário sem fechar a janela.
  const [vez, setVez] = useState(0);
  // Quantas pessoas entraram desde que a janela abriu.
  const feitas = useRef(0);
  // O formulário continua montado com a janela fechada (ver a lista), para o
  // "voltar" do navegador não jogar fora um rascunho. Quem fechou de
  // propósito recomeça em branco, mas só na próxima abertura: trocar o
  // formulário com a janela ainda fechando cortaria a saída dela.
  const [limpar, setLimpar] = useState(false);
  const [estavaAberta, setEstavaAberta] = useState(props.aberta);
  if (props.aberta !== estavaAberta) {
    setEstavaAberta(props.aberta);
    if (props.aberta && limpar) {
      setLimpar(false);
      setVez((v) => v + 1);
    }
  }
  // Fechada de propósito, o que ficou no formulário (nome, CPF, a senha
  // provisória) não fica guardado à toa: sai assim que a janela terminou de
  // fechar. A troca acima cobre quem reabre antes disso.
  useEffect(() => {
    if (props.aberta || !limpar) return;
    const espera = setTimeout(() => {
      setLimpar(false);
      setVez((v) => v + 1);
    }, 600);
    return () => clearTimeout(espera);
  }, [props.aberta, limpar]);
  // Ligado na hora em que a janela fecha de propósito, antes de qualquer
  // desenho: o "voltar" que o próprio fechar dispara não pode ser lido como
  // o "voltar" de quem ainda tem um rascunho.
  const fechando = useRef(false);
  useEffect(() => {
    if (!props.aberta) fechando.current = false;
  }, [props.aberta]);
  return (
    <Formulario
      key={vez}
      {...props}
      fechando={fechando}
      aoFechar={() => {
        const mudou = feitas.current > 0;
        feitas.current = 0;
        fechando.current = true;
        setLimpar(true);
        props.aoFechar(mudou);
      }}
      aoCriar={() => {
        feitas.current += 1;
      }}
      outra={() => setVez((v) => v + 1)}
    />
  );
}

function Formulario({
  aberta,
  aoFechar,
  devolverFocoA,
  email: podeEmail,
  cpf: podeCpf,
  master,
  cargos,
  lugares,
  aoCriar,
  outra,
  fechando,
}: Omit<Props, "aoFechar"> & {
  fechando: { current: boolean };
  aoFechar: () => void;
  aoCriar: () => void;
  outra: () => void;
}) {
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
  const [saindo, setSaindo] = useState(false);
  const cargo = cargos.find((c) => c.id === cargoId);
  const lugar = lugarEfetivo(cargo, lugares, escolhido);
  const preenchido = [nome, email, cpf, cargoId].some(Boolean);

  const convite = useEnvio(convidarPessoa, (r) => {
    aoCriar();
    recado(r.aviso ?? "Convite criado.");
    aoFechar();
  });
  const acesso = useEnvio(criarAcessoPorCpf, (r) => {
    aoCriar();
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

  const primeiroNome = nome.trim().split(/\s+/)[0];
  const { senha } = acesso.estado;

  // O "VOLTAR" DO NAVEGADOR. Ele tira `adicionar` do endereço e fecharia a
  // janela sem perguntar, jogando fora o rascunho; pior, a senha provisória,
  // que só aparece uma vez. O "voltar" não se cancela, então a tela avança de
  // novo para a entrada da janela e pergunta, como o Esc. Com a senha à
  // vista, só volta para ela: essa janela só fecha pelo botão.
  const vivo = useRef({ aberta, preenchido, senha: Boolean(senha) });
  vivo.current = { aberta, preenchido, senha: Boolean(senha) };
  useEffect(() => {
    const aoAndar = () => {
      const agora = vivo.current;
      if (fechando.current) return;
      if (!agora.aberta || !(agora.preenchido || agora.senha)) return;
      const endereco = new URL(window.location.href);
      if (endereco.searchParams.get("adicionar") === "uma") return;
      // Só quando o "voltar" ficou na lista: se saiu da tela, não há janela
      // para onde voltar.
      if (endereco.pathname !== "/pessoas") return;
      window.history.forward();
      if (!agora.senha) setSaindo(true);
    };
    window.addEventListener("popstate", aoAndar);
    return () => window.removeEventListener("popstate", aoAndar);
  }, [fechando]);

  // A senha só aparece agora. Esta janela é de confirmação: não fecha com
  // Esc nem com toque fora, só pelo botão de quem já anotou.
  if (senha) {
    return (
      <Dialogo
        alerta
        aberto={aberta}
        aoFechar={() => {}}
        largura="formulario"
        titulo={`O acesso de ${primeiroNome} está pronto`}
        texto="Entregue esta senha à própria pessoa, em particular."
        devolverFocoA={devolverFocoA}
      >
        <SenhaProvisoria senha={senha} />
        <BotoesDoDialogo>
          <Botao onClick={aoFechar}>Já anotei a senha</Botao>
          <Botao variante="secundario" onClick={outra}>
            Adicionar outra pessoa
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    );
  }

  // Cadastrou e a senha não voltou: quem cadastrou não é Master.
  if ("id" in acesso.estado && acesso.estado.id) {
    return (
      <Dialogo
        aberto={aberta}
        aoFechar={aoFechar}
        largura="formulario"
        titulo={`O cadastro de ${primeiroNome} está feito`}
        texto="Falta a senha. Peça ao Master para gerar a senha provisória e entregar à pessoa. Até lá, ela não consegue entrar."
        devolverFocoA={devolverFocoA}
        rodape={
          <>
            <Botao variante="secundario" onClick={outra}>
              Adicionar outra pessoa
            </Botao>
            <Botao onClick={aoFechar}>Ver pessoas</Botao>
          </>
        }
      >
        {null}
      </Dialogo>
    );
  }

  return (
    <>
      <Dialogo
        aberto={aberta}
        // Com algo preenchido, fechar pergunta antes: Esc e toque fora não
        // jogam fora o que a pessoa digitou.
        aoFechar={() => (preenchido ? setSaindo(true) : aoFechar())}
        largura="formulario"
        titulo="Adicionar pessoa"
        devolverFocoA={devolverFocoA}
        rodape={
          caminho && (
            <>
              <Botao
                variante="secundario"
                onClick={() => (preenchido ? setSaindo(true) : aoFechar())}
              >
                Cancelar
              </Botao>
              <Botao
                type="submit"
                form="adicionar-pessoa"
                carregando={envio.enviando}
              >
                {caminho === "email" ? "Enviar convite" : "Criar acesso"}
              </Botao>
            </>
          )
        }
      >
        <form
          id="adicionar-pessoa"
          ref={formulario}
          // Nunca por GET: se o script falhar e o navegador enviar o
          // formulário sozinho, o CPF não pode ir parar no endereço.
          method="post"
          noValidate
          className="grid grid-cols-1 gap-5"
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
            <>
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
              <AvisoDeErro
                mensagem={envio.estado.erro}
                resposta={envio.estado}
              />
            </>
          )}
          <p className="text-leitura text-apoio">
            Tem uma lista?{" "}
            <Link
              href="/pessoas/adicionar-varias"
              className="link-sublinhado inline-flex min-h-comando items-center font-medium text-tinta"
            >
              Adicionar várias de uma vez
            </Link>
          </p>
        </form>
      </Dialogo>

      <Dialogo
        alerta
        aberto={saindo}
        aoFechar={() => setSaindo(false)}
        titulo="Sair sem adicionar?"
        texto="O que você preencheu será perdido."
      >
        <BotoesDoDialogo>
          <Botao
            onClick={() => {
              setSaindo(false);
              aoFechar();
            }}
          >
            Sair sem adicionar
          </Botao>
          <Botao variante="secundario" onClick={() => setSaindo(false)}>
            Continuar aqui
          </Botao>
        </BotoesDoDialogo>
      </Dialogo>
    </>
  );
}
