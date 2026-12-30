// A ÁREA LOGADA ABRIU NUMA ABA: o que isso muda no aparelho, e quando.
// Fica fora da peça de tela para a ordem ter teste: errar aqui deixa dado no
// aparelho depois do Sair, ou apaga o pacote de quem está com a conta aberta.
//
// São três coisas, cada uma com a sua hora:
//
//   1. ANOTAR de quem é esta página (`definirConta`): SEMPRE, ao abrir. Não
//      apaga nada e não avisa ninguém. É por ela que o Sair sabe de quem é o
//      que apaga; sem a anotação ele acha que não há nada no aparelho e sai
//      calado, deixando pacote e fila para trás.
//
//   2. LIMPAR o que é de outra conta (marca e pacotes): no máximo UMA VEZ por
//      página aberta. Na hora, se a aba não lembra saída nenhuma; ou depois
//      de o servidor dizer que a sessão é DESTA conta, se lembra. Nunca só
//      porque a rede voltou: a sessão desta página pode ter acabado no
//      servidor sem ninguém apertar Sair (venceu, foi revogada), outra conta
//      pode ter entrado em outra aba, e a página parada apagaria o pacote de
//      quem está de fato com a conta aberta.
//
//   3. CONFERIR com o servidor e avisar as outras abas (`conferir`): a cada
//      vez que há rede. É o `conferirContaAberta` de `saida-da-conta.ts`.

type Resultado = "aberta" | "outra" | "nao";

type Passos = {
  /** Esta aba lembra uma saída? */
  lembraUmaSaida(): boolean;
  /** Anota (ou esquece, com `undefined`) de quem é esta página. */
  definirConta(chaveLocal: string | undefined): void;
  /** Tira do aparelho a marca e os pacotes que não são desta conta. */
  limparOAlheio(chaveLocal: string): void;
  /** Pergunta de quem é a sessão, se for o caso, e avisa as outras abas. */
  conferir(chaveLocal: string, aindaVale: () => boolean): Promise<Resultado>;
};

export function aberturaDaConta(chaveLocal: string, passos: Passos) {
  let vale = true;
  let limpou = false;
  const limpar = () => {
    if (limpou) return;
    limpou = true;
    passos.limparOAlheio(chaveLocal);
  };

  passos.definirConta(chaveLocal);
  if (!passos.lembraUmaSaida()) limpar();

  return {
    /** Chame ao abrir com rede, e de novo cada vez que a rede voltar. */
    async conferir(): Promise<Resultado> {
      const lembrava = passos.lembraUmaSaida();
      const resultado = await passos.conferir(chaveLocal, () => vale);
      if (!vale) return "nao";
      // Só o "aberta" que veio do servidor libera a limpeza. Sem saída
      // lembrada a resposta também é "aberta", mas ninguém foi perguntado.
      if (lembrava && resultado === "aberta") limpar();
      return resultado;
    },
    /** A página saiu da tela. */
    fechar() {
      vale = false;
      passos.definirConta(undefined);
    },
  };
}
