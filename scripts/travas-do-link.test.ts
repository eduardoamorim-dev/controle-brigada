import { describe, expect, it } from "vitest";
import { motivoParaRecusar, motivoParaRecusarODono } from "./travas-do-link";

const local = {
  NODE_ENV: "development",
  BETTER_AUTH_URL: "http://localhost:3000",
  DATABASE_URL: "postgres://brigada_app:dev_app@127.0.0.1:5434/brigada",
};
const email = ["pessoa@exemplo.test"];

describe("travas do script de link", () => {
  it("passa em desenvolvimento, local, com e-mail", () => {
    expect(motivoParaRecusar(local, email)).toBeNull();
  });

  it("recusa produção", () => {
    const producao = { ...local, NODE_ENV: "production" };
    expect(motivoParaRecusar(producao, email)).toContain("produção");
  });

  it.each([
    undefined,
    "",
    "https://controlebrigada.tech",
    "http://localhost.controlebrigada.tech",
  ])("recusa o endereço %s", (url) => {
    const ambiente = { ...local, BETTER_AUTH_URL: url };
    expect(motivoParaRecusar(ambiente, email)).toContain("localhost");
  });

  it.each([
    undefined,
    "postgres://brigada_app:dev_app@banco.exemplo.test:5432/brigada",
    "postgres://brigada_app:senha-de-verdade@127.0.0.1:5434/brigada",
    "postgres://brigada_app:dev_app@127.0.0.1:5434/brigada?host=outro.test",
  ])("recusa o banco %s, sem repetir a URL", (url) => {
    const motivo = motivoParaRecusar({ ...local, DATABASE_URL: url }, email);
    expect(motivo).toContain("banco");
    expect(motivo).not.toContain("postgres:");
  });

  it.each([
    [[]],
    [["sem-arroba"]],
    [["a@b.test", "c@d.test"]],
  ])("exige um e-mail explícito (%j)", (argumentos) => {
    expect(motivoParaRecusar(local, argumentos)).toContain("e-mail");
  });
});

describe("motivoParaRecusarODono", () => {
  it("só aceita o dono do banco de desenvolvimento, local", () => {
    const base = "postgres://brigada_dono:dev_dono@localhost:5434/brigada";
    expect(motivoParaRecusarODono(base)).toBeNull();
    for (const ruim of [
      undefined,
      base.replace("localhost", "db.exemplo.test"),
      base.replace(":dev_dono@", ":outra@"),
      `${base}?host=db.exemplo.test`,
    ]) {
      expect(motivoParaRecusarODono(ruim)).not.toBeNull();
    }
  });
});
