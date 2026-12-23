import "@/db/teste/ambiente";
import { describe, expect, it, vi } from "vitest";
import { aguardarEnvios, enviarDepois } from "./enviar";

vi.mock("server-only", () => ({}));
const depois = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", () => ({
  after: (tarefa: () => unknown) => depois.push(tarefa),
}));

describe("envio depois da resposta", () => {
  it("só roda quando o Next chama o after", async () => {
    const tarefa = vi.fn(async () => {});
    enviarDepois(tarefa);
    expect(tarefa).not.toHaveBeenCalled();
    await depois[0]();
    await aguardarEnvios();
    expect(tarefa).toHaveBeenCalledTimes(1);
  });
});
