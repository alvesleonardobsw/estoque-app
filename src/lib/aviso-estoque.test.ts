import { describe, expect, it } from "vitest";
import {
  escaparHtml,
  mensagemAvisoEstoque,
  mensagemEstoqueCompleto,
  montarFotoEstoque,
  mudancasEstoque,
} from "./aviso-estoque";

const frango350 = { id: "f350", nome: "Empadão de Frango 350g", estoque_atual: 12 };
const palmito350 = { id: "p350", nome: "Empadão de Palmito 350g", estoque_atual: 8 };
const calabresa200 = { id: "c200", nome: "Empadão de Calabresa 200g", estoque_atual: 6 };
const frango1kg = { id: "f1kg", nome: "Empadão de Frango 1kg", estoque_atual: 2 };
const empadinha = { id: "e50", nome: "Empadinha de Carne 50g", estoque_atual: 40 };

describe("montarFotoEstoque", () => {
  it("disponivel desconta os pedidos pendentes de cada produto", () => {
    const foto = montarFotoEstoque(
      [frango350, palmito350],
      [
        { produto_id: "f350", quantidade: 3 },
        { produto_id: "f350", quantidade: 4 },
      ],
    );

    expect(foto.get("f350")).toEqual({ nome: "Empadão de Frango 350g", estoque: 12, disponivel: 5 });
    expect(foto.get("p350")).toEqual({ nome: "Empadão de Palmito 350g", estoque: 8, disponivel: 8 });
  });

  it("deixa as empadinhas de fora", () => {
    const foto = montarFotoEstoque([frango350, empadinha, { ...empadinha, id: "e2", nome: " empadinha de frango 50g" }], []);
    expect([...foto.keys()]).toEqual(["f350"]);
  });
});

describe("mudancasEstoque", () => {
  it("so traz os produtos que mudaram", () => {
    const antes = montarFotoEstoque([frango350, palmito350], [{ produto_id: "f350", quantidade: 3 }]);
    const depois = montarFotoEstoque(
      [{ ...frango350, estoque_atual: 9 }, palmito350],
      [{ produto_id: "p350", quantidade: 2 }],
    );

    expect(mudancasEstoque(antes, depois)).toEqual([
      { nome: "Empadão de Frango 350g", antes: { estoque: 12, disponivel: 9 }, depois: { estoque: 9, disponivel: 9 } },
      { nome: "Empadão de Palmito 350g", antes: { estoque: 8, disponivel: 8 }, depois: { estoque: 8, disponivel: 6 } },
    ]);
  });

  it("sem mudanca devolve lista vazia", () => {
    expect(mudancasEstoque(montarFotoEstoque([frango350], []), montarFotoEstoque([frango350], []))).toEqual([]);
  });

  it("produto novo conta a partir de zero; produto que sumiu nao aparece", () => {
    const antes = montarFotoEstoque([frango350], []);
    const depois = montarFotoEstoque([palmito350], []);

    expect(mudancasEstoque(antes, depois)).toEqual([
      { nome: "Empadão de Palmito 350g", antes: { estoque: 0, disponivel: 0 }, depois: { estoque: 8, disponivel: 8 } },
    ]);
  });
});

describe("mensagemEstoqueCompleto", () => {
  it("agrupa por tamanho (menor primeiro) com titulo em negrito e caixa alta, sabores na ordem do cardapio", () => {
    const foto = montarFotoEstoque([palmito350, frango1kg, empadinha, frango350, calabresa200], []);

    expect(mensagemEstoqueCompleto(foto, "11/12/2026, 14:30")).toBe(
      [
        "📦 <b>Estoque completo</b> (11/12/2026, 14:30)",
        "",
        "<b>EMPADÃO 200G:</b>",
        "calabresa 6",
        "",
        "<b>EMPADÃO 350G:</b>",
        "frango 12",
        "palmito 8",
        "",
        "<b>EMPADÃO 1KG:</b>",
        "frango 2",
      ].join("\n"),
    );
  });

  it("mostra reservado e livre quando ha pedidos pendentes, e o que falta quando passa do estoque", () => {
    const foto = montarFotoEstoque(
      [frango350, palmito350, { ...calabresa200, nome: "Empadão de Calabresa 350g" }],
      [
        { produto_id: "f350", quantidade: 7 },
        { produto_id: "p350", quantidade: 10 },
        { produto_id: "c200", quantidade: 5 },
      ],
    );

    expect(mensagemEstoqueCompleto(foto, "agora")).toContain(
      [
        "frango 12 (reservado 7, livre 5)",
        "palmito 8 (reservado 10, ⚠️ faltam 2)",
        "calabresa 6 (reservado 5, livre 1)",
      ].join("\n"),
    );
  });

  it("nome fora do padrao vai para OUTROS com o nome inteiro, escapado", () => {
    const foto = montarFotoEstoque([{ id: "x", nome: "Torta <especial>", estoque_atual: 3 }], []);
    expect(mensagemEstoqueCompleto(foto, "agora")).toContain("<b>OUTROS:</b>\nTorta &lt;especial&gt; 3");
  });

  it("sem produtos avisa em vez de mandar lista vazia", () => {
    expect(mensagemEstoqueCompleto(new Map(), "agora")).toContain("Nenhum produto com estoque controlado.");
  });
});

describe("mensagemAvisoEstoque", () => {
  it("entrega: baixa o estoque e o reservado, o livre fica igual; sem pendentes mostra so o estoque", () => {
    const texto = mensagemAvisoEstoque("pedido entregue", [
      { nome: "Empadão de Frango 350g", antes: { estoque: 12, disponivel: 5 }, depois: { estoque: 9, disponivel: 5 } },
      { nome: "Empadão de Frango 200g", antes: { estoque: 3, disponivel: 3 }, depois: { estoque: 4, disponivel: 4 } },
    ]);

    expect(texto).toBe(
      [
        "📦 <b>Estoque atualizado</b>: pedido entregue",
        "",
        "<b>EMPADÃO 200G:</b>",
        "frango 3 → 4",
        "",
        "<b>EMPADÃO 350G:</b>",
        "frango 12 → 9 (reservado 7 → 4, livre 5)",
      ].join("\n"),
    );
  });

  it("pedido novo: estoque igual, seta no reservado e no livre; passando do estoque mostra o que falta", () => {
    const texto = mensagemAvisoEstoque("novo pedido", [
      { nome: "Empadão de Frango 350g", antes: { estoque: 12, disponivel: 8 }, depois: { estoque: 12, disponivel: 5 } },
      { nome: "Empadão de Palmito 350g", antes: { estoque: 2, disponivel: 2 }, depois: { estoque: 2, disponivel: -3 } },
    ]);

    expect(texto).toContain("frango 12 (reservado 4 → 7, livre 8 → 5)\npalmito 2 (reservado 0 → 5, ⚠️ faltam 3)");
  });

  it("estoque negativo sem pedidos pendentes mostra so o que falta", () => {
    const texto = mensagemAvisoEstoque("pedido entregue", [
      { nome: "Empadão de Frango 350g", antes: { estoque: 0, disponivel: 0 }, depois: { estoque: -1, disponivel: -1 } },
    ]);
    expect(texto).toContain("frango 0 → -1 (⚠️ faltam 1)");
  });

  it("sem mudancas nao gera mensagem", () => {
    expect(mensagemAvisoEstoque("novo pedido", [])).toBeNull();
  });
});

describe("escaparHtml", () => {
  it("escapa os caracteres que o Telegram interpreta no modo HTML", () => {
    expect(escaparHtml("A & B <c>")).toBe("A &amp; B &lt;c&gt;");
  });
});
