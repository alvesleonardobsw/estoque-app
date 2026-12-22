import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { fecharMeses, type Lancamento, type Venda } from "./financeiro";
import { montarPlanilha } from "./planilha";
import { dataExcel, escaparXml, gerarXlsx, numeroColuna } from "./xlsx";

function venda(dados: Partial<Venda> = {}): Venda {
  return {
    tipo: "empadao",
    cliente: "Judith",
    data: "2026-12-05",
    forma_pagamento: "pix",
    quantidade: 2,
    peso: "500 g",
    sabor: "Frango",
    valor: 66,
    entregue: true,
    pago: true,
    ...dados,
  };
}

function lancamento(dados: Partial<Lancamento>): Lancamento {
  return {
    id: "1",
    tipo: "despesa",
    descricao: "Manteiga",
    data: "2026-12-10",
    forma_pagamento: "debito",
    quantidade: 2,
    valor_unitario: 37,
    valor_total: 74,
    ...dados,
  };
}

function planilha(vendas: Venda[], lancamentos: Lancamento[] = [], mesAtual = "2026-12") {
  return montarPlanilha(fecharMeses({ mesInicial: "2026-12", mesAtual, saldoInicial: 100, vendas, lancamentos }));
}

describe("montarPlanilha", () => {
  it("poe cada venda e lancamento nas colunas de sempre", () => {
    const [dez] = planilha(
      [venda(), venda({ tipo: "empadinha", cliente: "Alef", quantidade: 10, valor: 40 })],
      [lancamento({}), lancamento({ tipo: "retirada", descricao: "Feira", quantidade: 1, valor_total: 33 })],
    );
    const valor = (ref: string) => dez.celulas.get(ref)?.valor;
    expect(dez.nome).toBe("Dez - 26");
    expect(["C5", "D5", "E5", "F5", "G5"].map(valor)).toEqual(["Manteiga", dataExcel("2026-12-10"), "DÉBITO", 2, 37]);
    expect(valor("H5")).toEqual({ formula: "ROUND(F5*G5,2)", valor: 74 });
    expect(["K5", "N5", "O5"].map(valor)).toEqual(["Alef", 10, 40]);
    expect(["R5", "T5", "U5", "V5", "W5", "X5"].map(valor)).toEqual(["Judith", "PIX", 2, "500 g", "Frango", 66]);
    expect(["Z5", "AC5"].map(valor)).toEqual(["Feira", 33]);
    expect(valor("X83")).toEqual({ formula: "SUM(X5:X81)", valor: 66 });
    expect(valor("D86")).toEqual({ formula: "(O83+X83+D95)-H83", valor: 132 });
    expect(valor("D91")).toEqual({ formula: "D86-AC83", valor: 99 });
    expect(valor("D95")).toBe(100);
  });

  it("pinta de amarelo o que nao foi entregue e marca NP em quem nao pagou", () => {
    const [dez] = planilha([venda({ entregue: false, pago: false }), venda()]);
    expect(dez.celulas.get("R5")?.estilo?.fundo).toBe("FFFF00");
    expect(dez.celulas.get("Y5")?.valor).toBe("NP");
    expect(dez.celulas.get("R6")?.estilo?.fundo).toBeUndefined();
    expect(dez.celulas.get("Y6")).toBeUndefined();
  });

  it("o saldo anterior puxa o lucro liquido do mes imediatamente anterior", () => {
    const abas = planilha([venda()], [], "2027-02");
    expect(abas[1].celulas.get("D95")?.valor).toEqual({ formula: "'Dez - 26'!D91", valor: 166 });
    expect(abas[2].celulas.get("D95")?.valor).toEqual({ formula: "'Jan - 27'!D91", valor: 166 });
  });

  it("aumenta a tabela quando o mes passa de 77 linhas, e o Resultado acompanha", () => {
    const abas = planilha(Array.from({ length: 90 }, () => venda()), [], "2027-01");
    expect(abas[0].celulas.get("X96")?.valor).toEqual({ formula: "SUM(X5:X94)", valor: 5940 });
    const resultado = abas.find((aba) => aba.nome === "Resultado")!;
    expect(resultado.celulas.get("G6")?.valor).toEqual({ formula: "'Dez - 26'!U96+'Jan - 27'!U83", valor: 180 });
    expect(resultado.celulas.get("C14")?.valor).toEqual({ formula: "C12+C8-C10", valor: 6040 });
  });
});

describe("gerarXlsx", () => {
  it("gera um zip com todas as partes e texto escapado", () => {
    const arquivos = unzipSync(gerarXlsx(planilha([venda({ cliente: '=A1 & "Cia" <x>\u0001' })])));
    const aba = strFromU8(arquivos["xl/worksheets/sheet1.xml"]);
    expect(aba).toContain("=A1 &amp; &quot;Cia&quot; &lt;x&gt;</t>");
    expect(aba).not.toContain("<f>=A1");
    expect(Object.keys(arquivos).filter((nome) => nome.startsWith("xl/charts/"))).toHaveLength(5);
    const tipos = strFromU8(arquivos["[Content_Types].xml"]);
    for (const nome of Object.keys(arquivos).filter((item) => /^xl\/.*(?<!\.rels)$/.test(item))) {
      expect(tipos).toContain(`PartName="/${nome}"`);
    }
  });

  it("converte colunas, datas e caracteres", () => {
    expect(numeroColuna("A")).toBe(1);
    expect(numeroColuna("AC")).toBe(29);
    expect(dataExcel("2026-12-22")).toBe(46378);
    expect(escaparXml("a\u0000b")).toBe("ab");
  });
});
