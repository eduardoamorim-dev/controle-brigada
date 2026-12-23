globalThis.fetch = () => {
  throw new Error("Teste tentando acessar a rede.");
};
