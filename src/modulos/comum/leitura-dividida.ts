/** Uma leitura presa não segura quem chega depois: passado isto, lê-se outra. */
const VIDA = 5_000;

// Todas as leituras em curso, para quem grava poder tirá-las. No escopo global,
// por precaução (como o pool em db/cliente.ts): se o módulo for carregado mais
// de uma vez no processo, a ação que grava ainda alcança a leitura de quem relê.
const global_ = globalThis as unknown as {
  __leituras?: Set<Map<string, Map<string, Promise<unknown>>>>;
};
global_.__leituras ??= new Set();
const leituras = global_.__leituras;

/**
 * Quem grava chama isto depois do commit e antes de reler: quem chegar daí em
 * diante começa uma leitura nova, que já vê o que foi gravado. Quem já esperava
 * a antiga continua com ela. Tira tudo da empresa, porque uma mudança na
 * estrutura vale para vários prédios.
 *
 * Com mais de um processo no servidor, a janela volta nos outros: cada um só
 * alcança as próprias leituras, e quem relê neles pode entrar numa começada
 * antes da gravação.
 */
export function esquecerLeituras(empresa: string) {
  for (const porEmpresa of leituras) porEmpresa.delete(empresa);
}

/**
 * Quem pede a mesma coisa ao mesmo tempo divide uma leitura só. Nada fica
 * guardado depois que ela termina, e um erro chega a quem a dividiu e não
 * marca o pedido seguinte.
 *
 * A `empresa` (a da sessão) e a `chave` são o que impede de entregar a um o que
 * é de outro: a chave traz tudo o que, dentro da empresa, muda o resultado. O
 * corte por pessoa é feito depois, em cada pedido, e o que volta daqui não se
 * altera. Com mais de um processo, cada um divide as suas.
 */
export function leituraDividida<T>() {
  const emCurso = new Map<string, Map<string, Promise<T>>>();
  leituras.add(emCurso);
  return (
    empresa: string,
    chave: string,
    ler: () => Promise<T>,
  ): Promise<T> => {
    const daEmpresa = emCurso.get(empresa) ?? new Map<string, Promise<T>>();
    const achada = daEmpresa.get(chave);
    if (achada) return achada;
    emCurso.set(empresa, daEmpresa);
    // Só tira se ainda for a dela: depois de uma retirada, a chave é de outra.
    const sair = () => {
      clearTimeout(vence);
      if (daEmpresa.get(chave) !== minha) return;
      daEmpresa.delete(chave);
      if (daEmpresa.size === 0 && emCurso.get(empresa) === daEmpresa) {
        emCurso.delete(empresa);
      }
    };
    const vence = setTimeout(sair, VIDA);
    vence.unref();
    const minha: Promise<T> = ler().finally(sair);
    daEmpresa.set(chave, minha);
    return minha;
  };
}

let fila = Promise.resolve();

/**
 * Quem dividiu uma leitura acorda junto, e cada um ainda monta o seu resultado.
 * Aqui é um por volta do Node, para o resto do servidor passar no meio. Em fila:
 * `setImmediate` pedidos juntos rodariam todos na mesma volta.
 */
export function vez() {
  fila = fila.then(() => new Promise<void>((pronto) => setImmediate(pronto)));
  return fila;
}
