"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { FolhaDoRelatorio } from "@/modulos/relatorios/tipos";

const numero = new Intl.NumberFormat("pt-BR");

/**
 * O relatório no papel. Só aparece na impressão (ver globals.css), posto
 * direto no `body`, como as etiquetas e as senhas: assim o resto da tela some
 * e a tabela pode se partir entre as páginas.
 *
 * As células chegam cruas do servidor, sem a proteção de fórmula do CSV. Aqui
 * elas entram sempre como texto comum do React, nunca como HTML.
 */
export function FolhaNoPapel({
  folha,
  deitada,
}: {
  folha: FolhaDoRelatorio;
  deitada: boolean;
}) {
  const [pronta, setPronta] = useState(false);

  // O portal precisa do document, que só existe no navegador.
  useEffect(() => setPronta(true), []);

  if (!pronta) return null;
  const { cabecalho, colunas, linhas, colunasNoCsv, total, aviso } = folha;
  return createPortal(
    // `data-theme="light"`: o papel é sempre claro, mesmo com a tela no escuro.
    <div data-theme="light" className="folha-de-relatorio hidden text-texto">
      {/* O tamanho da página vem junto da folha porque muda com a escolha. */}
      <style>{`@page { size: A4 ${deitada ? "landscape" : "portrait"}; margin: 12mm }`}</style>
      <table>
        {/* O navegador repete o `thead` no alto de cada página. Por isso o
            cabeçalho do relatório e o aviso de corte moram aqui: nenhuma
            página sai sem dizer de onde veio nem que está incompleta. */}
        <thead>
          <tr>
            <th colSpan={colunas.length} className="folha-cabecalho">
              <p className="folha-titulo">
                {cabecalho.empresa} · Relatório de {cabecalho.relatorio}
              </p>
              {aviso && <p className="folha-aviso">{aviso}</p>}
              <p>
                {cabecalho.lugar}
                {cabecalho.filtros.map((f) => (
                  <span key={f.rotulo}>
                    {" · "}
                    {f.rotulo}: {f.valor}
                  </span>
                ))}
              </p>
              <p>
                Gerado por {cabecalho.quemGerou} em {cabecalho.geradoEm}.{" "}
                {numero.format(linhas.length)}{" "}
                {linhas.length === 1 ? "linha" : "linhas"}
                {total > linhas.length && ` de ${numero.format(total)}`}.
                {colunasNoCsv > colunas.length &&
                  ` Relatório resumido: o CSV traz todas as ${colunasNoCsv} colunas.`}
              </p>
            </th>
          </tr>
          <tr>
            {colunas.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha, l) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: as linhas não mudam de ordem.
            <tr key={l}>
              {linha.map((celula, c) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: as colunas não mudam de ordem.
                <td key={c}>{celula}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    document.body,
  );
}
