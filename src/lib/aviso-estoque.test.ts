import { describe, expect, it } from "vitest";
import { mensagemAvisoEstoque, mensagemEstoqueCompleto, montarFotoEstoque, mudancasEstoque } from "./aviso-estoque";

const frango = { id: "f", nome: "Empada frango", estoque_atual: 12 };
const palmito = { id: "p", nome: "Empada palmito", estoque_atual: 8 };

describe("montarFotoEstoque", () => {
  it("disponivel desconta os pedidos pendentes de cada produto", () => {
    const foto = montarFotoEstoque(
      [frango, palmito],
      [
        { produto_id: "f", quantidade: 3 },
        { produto_id: "f", quantidade: 4 },
      ],
    );

    expect(foto.get("f")).toEqual({ nome: "Empada frango", estoque: 12, disponivel: 5 });
    expect(foto.get("p")).toEqual({ nome: "Empada palmito", estoque: 8, disponivel: 8 });
  });
});

describe("mudancasEstoque", () => {
  it("so traz os produtos que mudaram, em ordem alfabetica", () => {
    const antes = montarFotoEstoque([frango, palmito], [{ produto_id: "f", quantidade: 3 }]);
    const depois = montarFotoEstoque([{ ...frango, estoque_atual: 9 }, palmito], [{ produto_id: "p", quantidade: 2 }]);

    expect(mudancasEstoque(antes, depois)).toEqual([
      { nome: "Empada frango", antes: { estoque: 12, disponivel: 9 }, depois: { estoque: 9, disponivel: 9 } },
      { nome: "Empada palmito", antes: { estoque: 8, disponivel: 8 }, depois: { estoque: 8, disponivel: 6 } },
    ]);
  });

  it("sem mudanca devolve lista vazia", () => {
    const foto = montarFotoEstoque([frango], []);
    expect(mudancasEstoque(foto, montarFotoEstoque([frango], []))).toEqual([]);
  });

  it("produto novo conta a partir de zero; produto que sumiu nao aparece", () => {
    const antes = montarFotoEstoque([frango], []);
    const depois = montarFotoEstoque([palmito], []);

    expect(mudancasEstoque(antes, depois)).toEqual([
      { nome: "Empada palmito", antes: { estoque: 0, disponivel: 0 }, depois: { estoque: 8, disponivel: 8 } },
    ]);
  });
});

describe("mensagemAvisoEstoque", () => {
  it("mostra a seta so no valor que mudou e avisa quando falta", () => {
    const texto = mensagemAvisoEstoque("pedido entregue", [
      { nome: "Empada frango", antes: { estoque: 12, disponivel: 5 }, depois: { estoque: 9, disponivel: 5 } },
      { nome: "Empada palmito", antes: { estoque: 2, disponivel: 2 }, depois: { estoque: 2, disponivel: -3 } },
    ]);

    expect(texto).toBe(
      [
        "📦 Estoque atualizado: pedido entregue",
        "",
        "• Empada frango: estoque 12 → 9 · disponível 5",
        "• Empada palmito: estoque 2 · disponível 2 → -3 ⚠️ faltam 3",
      ].join("\n"),
    );
  });

  it("sem mudancas nao gera mensagem", () => {
    expect(mensagemAvisoEstoque("novo pedido", [])).toBeNull();
  });
});

describe("mensagemEstoqueCompleto", () => {
  it("lista todos os produtos em ordem alfabetica com estoque e disponivel", () => {
    const foto = montarFotoEstoque([palmito, frango], [{ produto_id: "p", quantidade: 10 }]);

    expect(mensagemEstoqueCompleto(foto, "11/12/2026, 14:30")).toBe(
      [
        "📦 Estoque completo (11/12/2026, 14:30)",
        "",
        "• Empada frango: estoque 12 · disponível 12",
        "• Empada palmito: estoque 8 · disponível -2 ⚠️ faltam 2",
      ].join("\n"),
    );
  });

  it("sem produtos avisa em vez de mandar lista vazia", () => {
    expect(mensagemEstoqueCompleto(new Map(), "agora")).toContain("Nenhum produto com estoque controlado.");
  });
});
