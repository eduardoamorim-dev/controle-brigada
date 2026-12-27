import { describe, expect, it } from "vitest";
import { cpfValido } from "@/modulos/identidade/cpf";
import {
  BUSCA_MAXIMA,
  buscaVaiAoEndereco,
  enderecoDaLista,
  LISTA_SEM_FILTRO,
  lerEstadoDaLista,
  limparBusca,
} from "./endereco-da-lista";
import { lerOrdem } from "./regras";

const ID = "3f2c1a9e-7b4d-4c1e-9a6f-0d2b8e5c7a11";
const OUTRO = "9d1e2f3a-4b5c-4d6e-8f70-1a2b3c4d5e6f";

describe("lerEstadoDaLista", () => {
  it("sem nada, é a lista sem filtro", () => {
    expect(lerEstadoDaLista({})).toEqual(LISTA_SEM_FILTRO);
  });

  it("lê cada parte do endereço", () => {
    expect(
      lerEstadoDaLista({
        tipo: "extintor",
        unidade: ID,
        predio: OUTRO,
        local: ID,
        situacao: "manutencao",
        busca: " EXT-01 ",
        aba: "vencido",
        ordem: "prazo",
        sentido: "desc",
        pagina: "3",
        item: OUTRO,
      }),
    ).toEqual({
      tipo: "extintor",
      unidadeId: ID,
      edificacaoId: OUTRO,
      localId: ID,
      situacao: "manutencao",
      busca: "EXT-01",
      aba: "vencido",
      ordem: { por: "prazo", sentido: "desc" },
      pagina: 2,
      item: OUTRO,
    });
  });

  it("ignora o que vem torto, sem erro", () => {
    expect(
      lerEstadoDaLista({
        tipo: "foguete",
        unidade: "1 or 1=1",
        predio: "",
        local: "../..",
        situacao: "sumiu",
        aba: "ontem",
        ordem: "senha",
        sentido: "desc",
        pagina: "-4",
        item: "x",
      }),
    ).toEqual(LISTA_SEM_FILTRO);
    for (const pagina of [
      "0",
      "1.5",
      "abc",
      "",
      "1e9999",
      "1e3",
      "0x10",
      " 2",
      "+2",
      "9999999999",
    ]) {
      expect(lerEstadoDaLista({ pagina }).pagina).toBe(0);
    }
    expect(lerEstadoDaLista({ pagina: "999999999" }).pagina).toBe(100_000);
    expect(lerEstadoDaLista({ pagina: "007" }).pagina).toBe(6);
  });

  it("sentido só vale com coluna, e o que não for desc é asc", () => {
    expect(lerEstadoDaLista({ sentido: "desc" }).ordem).toBeNull();
    expect(lerEstadoDaLista({ ordem: "codigo", sentido: "x" }).ordem).toEqual({
      por: "codigo",
      sentido: "asc",
    });
  });

  it("com a chave repetida, vale a primeira", () => {
    expect(lerEstadoDaLista({ tipo: ["hidrante", "extintor"] }).tipo).toBe(
      "hidrante",
    );
  });

  it("põe o id em minúsculas", () => {
    expect(lerEstadoDaLista({ item: ID.toUpperCase() }).item).toBe(ID);
  });
});

describe("enderecoDaLista", () => {
  it("sem filtro, é o endereço limpo", () => {
    expect(enderecoDaLista({})).toBe("/equipamentos");
    expect(enderecoDaLista(LISTA_SEM_FILTRO)).toBe("/equipamentos");
  });

  it("escreve só o que foge do padrão, sempre na mesma ordem", () => {
    expect(
      enderecoDaLista({
        item: ID,
        pagina: 1,
        ordem: { por: "inspecao", sentido: "asc" },
        aba: "breve",
        tipo: "alarme",
      }),
    ).toBe(
      `/equipamentos?tipo=alarme&aba=breve&ordem=inspecao&pagina=2&item=${ID}`,
    );
  });

  it("volta ao mesmo estado quando lido de novo", () => {
    const estado = {
      ...LISTA_SEM_FILTRO,
      tipo: "sinalizacao" as const,
      edificacaoId: ID,
      situacao: "retirado" as const,
      aba: "sem_prazo" as const,
      ordem: { por: "predio" as const, sentido: "desc" as const },
      pagina: 4,
      item: OUTRO,
    };
    const endereco = new URL(enderecoDaLista(estado), "http://x");
    expect(lerEstadoDaLista(Object.fromEntries(endereco.searchParams))).toEqual(
      estado,
    );
  });
});

describe("a busca por texto no endereço", () => {
  it("lê a chave busca, limpa, e sem ela é vazio", () => {
    expect(lerEstadoDaLista({}).busca).toBe("");
    expect(lerEstadoDaLista({ busca: "EXT-01" }).busca).toBe("EXT-01");
    expect(lerEstadoDaLista({ busca: "  perto da porta  " }).busca).toBe(
      "perto da porta",
    );
    expect(lerEstadoDaLista({ busca: ["E-2", "outra"] }).busca).toBe("E-2");
    expect(lerEstadoDaLista({ busca: "   " }).busca).toBe("");
    expect(lerEstadoDaLista({ busca: "" }).busca).toBe("");
  });

  it("valores hostis: sem caractere de controle e no máximo 100", () => {
    // O nulo derrubaria a consulta no Postgres.
    expect(limparBusca("EX\u0000T\u0007-\u001b01\u007f\u0085")).toBe("EXT-01");
    expect(limparBusca("\u0000\n\t\r")).toBe("");
    // Quebra de linha no meio sai; a das pontas também.
    expect(limparBusca("\nA\r\nB\t")).toBe("AB");
    // O resto fica como foi digitado: quem escapa é a consulta e o endereço.
    for (const texto of [
      "%_\\",
      "' or 1=1 --",
      "<script>",
      "a&b=c#d?e",
      "çãé",
    ]) {
      expect(limparBusca(texto)).toBe(texto);
      expect(lerEstadoDaLista({ busca: texto }).busca).toBe(texto);
    }
    // O que não é texto é busca vazia.
    for (const torto of [undefined, null, 7, {}, [], true]) {
      expect(limparBusca(torto)).toBe("");
    }
    expect(BUSCA_MAXIMA).toBe(100);
    expect(limparBusca("x".repeat(100))).toHaveLength(100);
    expect(limparBusca("x".repeat(101))).toBe("x".repeat(100));
    expect(lerEstadoDaLista({ busca: "y".repeat(5000) }).busca).toBe(
      "y".repeat(100),
    );
    // O espaço das pontas sai antes do corte.
    expect(limparBusca(`  ${"z".repeat(100)}  `)).toBe("z".repeat(100));
  });

  it("escreve busca depois de situacao e antes de aba, só quando não vazia", () => {
    expect(enderecoDaLista({ busca: "" })).toBe("/equipamentos");
    expect(enderecoDaLista({ busca: "  \u0000 " })).toBe("/equipamentos");
    expect(enderecoDaLista({ busca: " EXT-01 " })).toBe(
      "/equipamentos?busca=EXT-01",
    );
    expect(
      enderecoDaLista({
        tipo: "extintor",
        situacao: "manutencao",
        busca: "porta 2",
        aba: "vencido",
        pagina: 1,
        item: ID,
      }),
    ).toBe(
      `/equipamentos?tipo=extintor&situacao=manutencao&busca=porta+2&aba=vencido&pagina=2&item=${ID}`,
    );
    // Cortada também na escrita.
    expect(enderecoDaLista({ busca: "x".repeat(300) })).toBe(
      `/equipamentos?busca=${"x".repeat(100)}`,
    );
  });

  it("ida e volta: o que se escreve se lê igual, com caractere que o endereço escapa", () => {
    for (const busca of [
      "EXT-01",
      "porta 2 & saída #3?",
      "50% do_corredor\\fim",
      "a=b+c/d",
      "çãé ñ 火",
      "x".repeat(100),
    ]) {
      const estado = { ...LISTA_SEM_FILTRO, aba: "breve" as const, busca };
      const endereco = new URL(enderecoDaLista(estado), "http://x");
      expect(
        lerEstadoDaLista(Object.fromEntries(endereco.searchParams)),
      ).toEqual(estado);
      // Só as chaves esperadas: a busca não vira outra chave do endereço.
      expect([...endereco.searchParams.keys()]).toEqual(["busca", "aba"]);
    }
  });
});

describe("CPF na busca não vai ao endereço", () => {
  // CPFs de exemplo, com os dígitos verificadores certos.
  const CPF = "52998224725";
  const PONTUADO = "529.982.247-25";
  // Os mesmos nove primeiros, com o último dígito errado: é número de selo.
  const SELO = "52998224726";

  it("os exemplos são o que dizem ser", () => {
    expect(cpfValido(CPF)).toBe(true);
    expect(cpfValido(PONTUADO)).toBe(true);
    expect(cpfValido(SELO)).toBe(false);
  });

  it("CPF válido, com ou sem pontuação, não é escrito nem lido", () => {
    for (const busca of [
      CPF,
      PONTUADO,
      ` ${CPF} `,
      "529 982 247 25",
      "529-982-247-25",
      // No meio de outro texto também.
      `cpf ${PONTUADO}`,
      `EXT-01 ${CPF} porta`,
      `${CPF}\u0000`,
      // Dois separadores seguidos, separador fora do lugar e outros sinais.
      "529. 982. 247 - 25",
      "529  982  247  25",
      "52.998.224.725",
      "5299-8224-725",
      "529/982/247/25",
      "529,982,247,25",
      "529.982.247/25",
      "529–982–247—25",
      "529_982_247_25",
      "529:982:247:25",
      "5 2 9 9 8 2 2 4 7 2 5",
      // Caractere que não se vê no meio: largura zero e hífen suave.
      "529\u200b982\u200b247\u200b25",
      "529\u00ad982\u00ad247\u00ad25",
      "529\u2060982\ufeff24725",
      // Letra no meio.
      "529a982b247c25",
      // Algarismos de largura dupla.
      "５２９９８２２４７２５",
      // Dentro de uma sequência mais longa de algarismos.
      `${CPF}0`,
      `1${CPF}`,
      `00${CPF}99`,
      // Um selo de onze algarismos e, depois, um CPF.
      `${SELO} ${CPF}`,
      `${CPF} ${SELO}`,
      // O resto da sonda da revisão de segurança.
      `ext${CPF}`,
      `o equipamento ${PONTUADO} da portaria`,
      `${CPF} ${PONTUADO}`,
      "529\u00a0982\u00a0247\u00a025",
      "529\t982\t247\t25",
      "529 - 982 - 247 - 25",
      "5299.8224.725",
      "52\u200b9982247\u200b25",
      `0${CPF}00`,
      `1${CPF}`.padStart(14, "9"),
    ]) {
      expect([busca, buscaVaiAoEndereco(busca)]).toEqual([busca, false]);
      expect(enderecoDaLista({ busca })).toBe("/equipamentos");
      expect(lerEstadoDaLista({ busca }).busca).toBe("");
      // O resto do estado continua indo.
      expect(enderecoDaLista({ tipo: "extintor", busca, aba: "breve" })).toBe(
        "/equipamentos?tipo=extintor&aba=breve",
      );
      expect(
        lerEstadoDaLista({ tipo: "extintor", busca, aba: "breve" }),
      ).toEqual({ ...LISTA_SEM_FILTRO, tipo: "extintor", aba: "breve" });
    }
  });

  it("onze algarismos com dígito errado, e o que não tem onze, vão", () => {
    for (const busca of [
      SELO,
      "529.982.247-26",
      // Todos iguais passam na conta, mas não são CPF.
      "11111111111",
      // Dez algarismos, e doze sem CPF dentro.
      CPF.slice(0, 10),
      "529982247260",
      // Dois selos seguidos.
      `${SELO} ${SELO}`,
      // Algarismos espalhados que não formam CPF.
      "EXT-0012 bloco 3 sala 204",
      "EXT-0012",
      "2024-000123",
      "",
    ]) {
      expect([busca, buscaVaiAoEndereco(busca)]).toEqual([busca, true]);
      expect(lerEstadoDaLista({ busca }).busca).toBe(busca);
      // Nenhuma sequência de onze algarismos dos exemplos é CPF.
      const algarismos = busca.replace(/\D/g, "");
      for (let i = 0; i + 11 <= algarismos.length; i++) {
        expect(cpfValido(algarismos.slice(i, i + 11))).toBe(false);
      }
    }
    expect(enderecoDaLista({ busca: SELO })).toBe(
      `/equipamentos?busca=${SELO}`,
    );
    for (const torto of [undefined, null, 7, {}]) {
      expect(buscaVaiAoEndereco(torto)).toBe(true);
    }
  });

  it("CPF cortado pelo limite de 100 não é mais CPF: vai, e o que vai não é o CPF", () => {
    // Noventa e cinco letras e o CPF: só cabem os cinco primeiros algarismos.
    const busca = `${"x".repeat(95)}${CPF}`;
    expect(buscaVaiAoEndereco(busca)).toBe(true);
    expect(lerEstadoDaLista({ busca }).busca).toBe(`${"x".repeat(95)}52998`);
    expect(enderecoDaLista({ busca })).not.toContain(CPF);
  });

  it("limite conhecido: algarismo de outro alfabeto que o NFKC não converte não é visto", () => {
    // Arábico-índicos. O validador do cadastro também não os lê como CPF.
    const outro = "٥٢٩٩٨٢٢٤٧٢٥";
    expect(buscaVaiAoEndereco(outro)).toBe(true);
  });

  it("ida e volta: o selo volta igual, o CPF volta vazio", () => {
    const ler = (busca: string) => {
      const estado = { ...LISTA_SEM_FILTRO, tipo: "extintor" as const, busca };
      const endereco = new URL(enderecoDaLista(estado), "http://x");
      return {
        chaves: [...endereco.searchParams.keys()],
        lido: lerEstadoDaLista(Object.fromEntries(endereco.searchParams)),
        texto: endereco.href,
      };
    };
    expect(ler(SELO)).toMatchObject({
      chaves: ["tipo", "busca"],
      lido: { tipo: "extintor", busca: SELO },
    });
    for (const busca of [CPF, PONTUADO]) {
      const volta = ler(busca);
      expect(volta.chaves).toEqual(["tipo"]);
      expect(volta.lido).toEqual({ ...LISTA_SEM_FILTRO, tipo: "extintor" });
      // Nenhum pedaço do CPF no endereço.
      expect(volta.texto).not.toContain("529");
    }
  });
});

describe("lerOrdem", () => {
  it("aceita só as colunas da lista", () => {
    expect(lerOrdem({ por: "prazo", sentido: "desc" })).toEqual({
      por: "prazo",
      sentido: "desc",
    });
    expect(lerOrdem({ por: "codigo" })).toEqual({
      por: "codigo",
      sentido: "asc",
    });
    for (const torta of [
      null,
      undefined,
      "prazo",
      {},
      { por: "senha" },
      { por: "1; drop table" },
    ]) {
      expect(lerOrdem(torta)).toBeNull();
    }
  });
});
