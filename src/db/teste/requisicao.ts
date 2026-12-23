// O que as ações leem do Next, no lugar de uma requisição de verdade. Cada teste
// declara o vi.mock apontando para cá, porque o mock precisa estar no arquivo.
export const requisicao = {
  ip: "",
  cookie: "",
  gravados: new Map<string, string>(),
};

export const nextHeaders = {
  headers: async () =>
    new Headers({
      "cf-connecting-ip": requisicao.ip,
      origin: "http://localhost:3000",
      cookie: requisicao.cookie,
    }),
  cookies: async () => ({
    get: (nome: string) => {
      const valor = requisicao.gravados.get(nome);
      return valor === undefined ? undefined : { value: valor };
    },
    set: (nome: string, valor: string) => requisicao.gravados.set(nome, valor),
  }),
};

export const nextNavigation = {
  redirect: (destino: string) => {
    throw new Error(`redirect:${destino}`);
  },
};
