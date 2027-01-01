import { describe, expect, it } from "vitest";
import {
  dataDaVenda,
  ehData,
  ehMes,
  fecharMeses,
  lerQuantidade,
  lerValor,
  limitesDoMes,
  rotuloMes,
  somarMeses,
  vendasDosPedidos,
  type Lancamento,
  type PedidoVenda,
} from "./financeiro";

function pedido(dados: Partial<PedidoVenda> = {}): PedidoVenda {
  return {
    cliente: "Maria",
    status: "entregue",
    pago: true,
    forma_pagamento: "pix",
    data_entrega_prevista: "2026-12-05",
    data_entrega: "2026-12-07T15:00:00Z",
    created_at: "2026-12-01T15:00:00Z",
    itens: [
      { produto: { nome: "Empadão de Frango 500g", sabor: "frango", preco_variavel: false }, quantidade: 2, subtotal: 66 },
    ],
    ...dados,
  };
}

function lancamento(dados: Partial<Lancamento>): Lancamento {
  return {
    id: "1",
    tipo: "despesa",
    descricao: "Manteiga",
    data: "2026-12-10",
    forma_pagamento: "pix",
    quantidade: 1,
    valor_unitario: dados.valor_total ?? 10,
    valor_total: 10,
    ...dados,
  };
}

describe("dataDaVenda", () => {
  it("usa a entrega combinada, mesmo marcada como entregue dias depois", () => {
    expect(dataDaVenda(pedido())).toBe("2026-12-05");
  });

  it("sem entrega combinada, usa o dia da entrega no horario de Brasilia", () => {
    // 01/12 as 01:30 UTC ainda e 30/11 no Brasil.
    expect(dataDaVenda(pedido({ data_entrega_prevista: null, data_entrega: "2026-12-01T01:30:00Z" }))).toBe("2026-11-30");
  });

  it("sem nenhuma das duas, usa a criacao", () => {
    expect(dataDaVenda(pedido({ data_entrega_prevista: null, data_entrega: null }))).toBe("2026-12-01");
  });
});

describe("vendasDosPedidos", () => {
  it("separa empadinha de empadao e tira peso e sabor do produto, uma linha por item", () => {
    const vendas = vendasDosPedidos([
      pedido({
        status: "pendente",
        pago: false,
        itens: [
          // No cadastro real, varios produtos tem o sabor padrao "frango" na coluna.
          { produto: { nome: "Empadão de Camarão 1kg", sabor: "frango", preco_variavel: false }, quantidade: 1, subtotal: 95 },
          { produto: { nome: "Empadinha de Carne 50g", sabor: "carne", preco_variavel: false }, quantidade: 10, subtotal: 50 },
          { produto: { nome: "Empadão de Palmito na Travessa", sabor: "palmito", preco_variavel: true }, quantidade: 1, subtotal: 217 },
        ],
      }),
    ]);
    expect(vendas.map(({ tipo, peso, sabor, valor, pago, entregue }) => [tipo, peso, sabor, valor, pago, entregue])).toEqual([
      ["empadao", "1 Kg", "Camarão", 95, false, false],
      ["empadinha", "50 g", "Carne", 50, false, false],
      ["empadao", "Travessa", "Palmito", 217, false, false],
    ]);
  });
});

describe("fecharMeses", () => {
  const base = { mesInicial: "2026-12", mesAtual: "2027-01", saldoInicial: 100, vendas: [], lancamentos: [] };

  it("calcula os lucros como a planilha e leva o saldo para o mes seguinte", () => {
    const [dez, jan] = fecharMeses({
      ...base,
      vendas: vendasDosPedidos([pedido(), pedido({ pago: false })]),
      lancamentos: [
        lancamento({ valor_total: 30.1 }),
        lancamento({ tipo: "retirada", valor_total: 20.2 }),
        lancamento({ data: "2027-01-02", valor_total: 5 }),
      ],
    });
    expect(dez).toMatchObject({
      totalVendas: 132,
      totalDespesas: 30.1,
      totalRetiradas: 20.2,
      aReceber: 66,
      saldoAnterior: 100,
      lucroBruto: 201.9,
      lucroLiquido: 181.7,
    });
    expect(jan).toMatchObject({ mes: "2027-01", saldoAnterior: 181.7, lucroLiquido: 176.7 });
  });

  it("ignora o que e anterior ao mes inicial (ja esta no saldo)", () => {
    const [dez] = fecharMeses({
      ...base,
      vendas: vendasDosPedidos([pedido({ data_entrega_prevista: "2026-11-30" })]),
      lancamentos: [lancamento({ data: "2026-11-30" })],
    });
    expect(dez).toMatchObject({ totalVendas: 0, totalDespesas: 0, lucroLiquido: 100 });
  });

  it("nao acumula erro de ponto flutuante", () => {
    const [dez] = fecharMeses({
      ...base,
      saldoInicial: 0,
      lancamentos: [lancamento({ valor_total: 0.1 }), lancamento({ valor_total: 0.2 })],
    });
    expect(dez.totalDespesas).toBe(0.3);
  });

  it("vai ate a ultima entrega marcada, mas no maximo um ano para frente", () => {
    const com = (data: string) =>
      fecharMeses({ ...base, vendas: vendasDosPedidos([pedido({ data_entrega_prevista: data })]) }).at(-1)?.mes;
    expect(com("2027-03-01")).toBe("2027-03");
    expect(com("2062-12-01")).toBe("2028-01");
  });

  it("mostra o mes inicial mesmo que ele esteja no futuro", () => {
    expect(fecharMeses({ ...base, mesInicial: "2029-01" }).map((item) => item.mes)).toEqual(["2029-01"]);
  });
});

describe("campos digitados", () => {
  it.each([
    ["1.234,56", 1234.56],
    ["2092,98", 2092.98],
    ["19.80", 19.8],
    ["R$ 20", 20],
    ["1.500", 1500],
    ["-50,00", -50],
    ["", null],
    ["abc", null],
    ["1,2,3", null],
    ["10,999", null],
  ])("lerValor(%j) -> %j", (texto, esperado) => expect(lerValor(texto)).toBe(esperado));

  it.each([
    ["2", 2],
    ["2,35", 2.35],
    ["0.385", 0.385],
    ["0", null],
    ["-1", null],
    ["", null],
  ])("lerQuantidade(%j) -> %j", (texto, esperado) => expect(lerQuantidade(texto)).toBe(esperado));

  it("valida datas e meses", () => {
    expect(ehData("2026-12-31")).toBe(true);
    expect(ehData("2026-02-30")).toBe(false);
    expect(ehData("31/12/2026")).toBe(false);
    expect(ehMes("2026-12")).toBe(true);
    expect(ehMes("2026-13")).toBe(false);
  });
});

describe("meses", () => {
  it("usa o nome das abas da planilha", () => expect(rotuloMes("2026-12")).toBe("Dez - 26"));
  it("vira o ano nos dois sentidos", () => {
    expect(somarMeses("2026-12", 1)).toBe("2027-01");
    expect(somarMeses("2026-01", -1)).toBe("2025-12");
    expect(limitesDoMes("2026-12")).toEqual({
      inicio: "2026-12-01T00:00:00-03:00",
      fim: "2027-01-01T00:00:00-03:00",
    });
  });
});
