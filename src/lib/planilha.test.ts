import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { fecharMeses, type Lancamento, type Venda } from "./financeiro";
import { montarPlanilha } from "./planilha";
import { dataExcel, escaparXml, gerarXlsx, letraColuna, numeroColuna } from "./xlsx";

function venda(dados: Partial<Venda> = {}): Venda {
  return {
    tipo: "empadao",
    cliente: "Judith",
    produto: "Empadão de Frango 500g",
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
  return montarPlanilha(
    fecharMeses({ mesInicial: "2026-12", mesAtual, saldoInicial: 100, vendas, lancamentos }),
    vendas,
    mesAtual,
  );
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

describe("aba Estatísticas", () => {
  const vendas = [
    venda({ data: "2026-11-10", quantidade: 17, valor: 561 }),
    venda({ data: "2026-12-05", quantidade: 2, valor: 66, entregue: false }),
    venda({ produto: "Empadão de Frango 1kg", data: "2026-11-12", quantidade: 4, valor: 260 }),
    venda({ produto: "Empadão de Frango na Travessa", quantidade: 1, valor: 162 }),
    venda({ produto: "Empadão de Carne 350g", sabor: "Carne", quantidade: 3, valor: 81 }),
    venda({ tipo: "empadinha", produto: "Empadinha de Frango 50g", data: "2026-04-03", quantidade: 6, valor: 24 }),
  ];
  const aba = planilha(vendas).find((item) => item.nome === "Estatísticas")!;
  const valor = (ref: string) => aba.celulas.get(ref)?.valor;

  it("lista produtos por sabor e peso e meses do mais novo ao mais antigo, com os de antes do controle", () => {
    expect([4, 5, 6, 7, 8, 9, 10].map((linha) => valor(`E${linha}`))).toEqual([
      "Todos os empadões",
      "Empadão de Carne 350g",
      "Empadão de Frango 500g",
      "Empadão de Frango 1kg",
      "Empadão de Frango na Travessa",
      "Todas as empadinhas",
      "Empadinha de Frango 50g",
    ]);
    expect(["F3", "G3", "H3", "I3"].map(valor)).toEqual(["Todos os meses", "Dez - 26", "Nov - 26", "Abr - 26"]);
    expect(aba.listas).toEqual([
      { celula: "C4", opcoes: "$E$4:$E$10" },
      { celula: "C5", opcoes: "$F$3:$I$3" },
    ]);
  });

  it("conta quantidade e valor por produto e mes, com os totais", () => {
    expect(["G6", "H6"].map(valor)).toEqual([2, 17]);
    expect(valor("F6")).toEqual({ formula: "SUM(G6:I6)", valor: 19 });
    expect(valor("H4")).toEqual({ formula: "SUM(H5:H8)", valor: 21 });
    expect(valor("H17")).toBe(561);
  });

  it("abre em todos os empadoes do mes atual e busca o que for escolhido", () => {
    expect(["C4", "C5"].map(valor)).toEqual(["Todos os empadões", "Dez - 26"]);
    // Texto: senao o Excel vira "Nov - 26" em data ao escolher e a busca nao acha o mes.
    expect(["C4", "C5"].map((ref) => aba.celulas.get(ref)?.estilo?.formato)).toEqual(["@", "@"]);
    expect(valor("C7")).toEqual({
      formula: 'IFERROR(INDEX($F$4:$I$10,MATCH($C$4,$E$4:$E$10,0),MATCH($C$5,$F$3:$I$3,0)),"")',
      valor: 6,
    });
    expect(valor("C8")).toEqual({
      formula: 'IFERROR(INDEX($F$15:$I$21,MATCH($C$4,$E$4:$E$10,0),MATCH($C$5,$F$3:$I$3,0)),"")',
      valor: 309,
    });
  });

  it("funciona sem nenhuma venda", () => {
    const vazia = planilha([]).find((item) => item.nome === "Estatísticas")!;
    expect(vazia.celulas.get("G4")?.valor).toBe(0);
    expect(vazia.celulas.get("C7")?.valor).toMatchObject({ valor: 0 });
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

  it("grava as listas de escolha antes das margens, como o Excel exige", () => {
    const arquivos = unzipSync(gerarXlsx(planilha([venda()])));
    const xml = strFromU8(arquivos["xl/worksheets/sheet3.xml"]);
    expect(xml).toMatch(/<\/mergeCells><dataValidations count="2">.*<\/dataValidations><pageMargins/);
    expect(xml).toContain('sqref="C4"><formula1>$E$4:$E$6</formula1>');
    expect(strFromU8(arquivos["xl/worksheets/sheet1.xml"])).not.toContain("dataValidations");
  });

  it("converte colunas, datas e caracteres", () => {
    expect(numeroColuna("A")).toBe(1);
    expect(numeroColuna("AC")).toBe(29);
    expect([1, 26, 27, 52, 53, 703].map(letraColuna)).toEqual(["A", "Z", "AA", "AZ", "BA", "AAA"]);
    expect(dataExcel("2026-12-22")).toBe(46378);
    expect(escaparXml("a\u0000b")).toBe("ab");
  });
});
