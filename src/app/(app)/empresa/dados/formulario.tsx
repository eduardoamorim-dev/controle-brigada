"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type EstadoDaEquipe,
  salvarDadosDaEmpresa,
} from "@/modulos/organizacoes/acoes";
import { AvisoDeErro } from "@/ui/aviso";
import { Botao } from "@/ui/botao";
import { Campo } from "@/ui/campo";
import { useRecado } from "@/ui/recado";
import { useEnvio } from "../../use-envio";

export function FormularioDaEmpresa({
  dados,
}: {
  dados: { nome: string; versao: string };
}) {
  const router = useRouter();
  const recado = useRecado();
  const [nome, setNome] = useState(dados.nome);
  // Os dados mudaram no servidor (por esta gravação ou pela de outra pessoa):
  // o campo passa a mostrar o que ficou lá.
  const [lida, setLida] = useState(dados.versao);
  if (lida !== dados.versao) {
    setLida(dados.versao);
    setNome(dados.nome);
  }
  const formulario = useRef<HTMLFormElement>(null);
  const { estado, enviando, enviar } = useEnvio<EstadoDaEquipe>(
    salvarDadosDaEmpresa,
    (r) => {
      if (r.aviso) recado(r.aviso);
      // A versão nova vem com a página; o nome do menu, também.
      router.refresh();
    },
  );
  // O campo e o botão desabilitam no envio e o foco se perde. Na volta ele
  // vai ao campo recusado ou, sem recusa de campo, ao botão.
  const semResposta = useRef(estado);
  useEffect(() => {
    if (estado === semResposta.current) return;
    const f = formulario.current;
    (
      f?.querySelector<HTMLElement>("[aria-invalid=true]") ??
      f?.querySelector<HTMLElement>("[type=submit]")
    )?.focus();
  }, [estado]);

  return (
    <form
      ref={formulario}
      noValidate
      className="mt-secao grid max-w-[35rem] grid-cols-1 gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const envio = new FormData();
        envio.set("nome", nome);
        // A que a página leu: se alguém gravou no meio, o servidor recusa.
        envio.set("versao", dados.versao);
        enviar(envio);
      }}
    >
      <AvisoDeErro mensagem={estado.erro} resposta={estado} />
      <Campo
        rotulo="Nome da empresa"
        name="nome"
        maxLength={120}
        autoComplete="organization"
        ajuda="Aparece no menu, nos relatórios e nas etiquetas."
        value={nome}
        erro={estado.campos?.nome}
        disabled={enviando}
        onChange={(e) => setNome(e.target.value)}
      />
      <div>
        <Botao type="submit" tamanho="grande" carregando={enviando}>
          Salvar
        </Botao>
      </div>
    </form>
  );
}
