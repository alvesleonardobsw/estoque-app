import { describe, expect, it } from "vitest";
import { ehUuid, lerFiltroStatus, urlPedidos } from "./url-pedidos";

describe("url da lista de pedidos", () => {
  it("le o filtro e ignora valores desconhecidos", () => {
    expect(lerFiltroStatus("pendente")).toBe("pendente");
    expect(lerFiltroStatus("entregue")).toBe("entregue");
    expect(lerFiltroStatus("outro")).toBe("todos");
    expect(lerFiltroStatus(null)).toBe("todos");
  });

  // Regressao: fix(pedidos). O link de editar perdia o filtro e voltava para "Todos".
  it("regressao: mantem o filtro ao editar e ao voltar", () => {
    expect(urlPedidos("pendente", "", "abc")).toBe("/pedidos?status=pendente&editar=abc");
    expect(urlPedidos("pendente")).toBe("/pedidos?status=pendente");
    expect(urlPedidos("todos", "", "abc")).toBe("/pedidos?editar=abc");
    expect(urlPedidos("todos")).toBe("/pedidos");
  });

  it("mantem o mes escolhido", () => {
    expect(urlPedidos("todos", "2026-12")).toBe("/pedidos?mes=2026-12");
    expect(urlPedidos("entregue", "2026-12", "abc")).toBe("/pedidos?status=entregue&mes=2026-12&editar=abc");
  });

  it("reconhece uuid", () => {
    expect(ehUuid("3f2b8c1e-9d4a-4c6b-8e7f-0a1b2c3d4e5f")).toBe(true);
    expect(ehUuid("invalido")).toBe(false);
    expect(ehUuid("")).toBe(false);
  });
});
