import type { CargoComLugares } from "@/modulos/organizacoes/pessoas";

export type CargoDaTela = CargoComLugares;

export type Poderes = {
  cadastrar: boolean;
  convidar: boolean;
  /** Dar e tirar cargos em algum lugar. */
  atribuir: boolean;
  /** Na empresa inteira: o cargo de um convite pede isso. */
  atribuirNaEmpresa: boolean;
};
