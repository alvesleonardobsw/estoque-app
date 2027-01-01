// Controle financeiro mensal: vendas (dos pedidos), despesas, retiradas e o saldo que passa de
// um mes para o outro. Alimenta a tela Financeiro e a planilha Excel. Meses sao "aaaa-mm" e
// datas "aaaa-mm-dd", sem passar por Date para nao mudar de dia.

import { extrairPesoDoNome, obterSaborEfetivo, type Sabor } from "./produtos";

export type TipoLancamento = "despesa" | "retirada";

export type Lancamento = {
  id: string;
  tipo: TipoLancamento;
  descricao: string;
  data: string;
  forma_pagamento: string | null;
  quantidade: number;
  valor_unitario: number;
  valor_total: number;
};

export type PedidoVenda = {
  cliente: string;
  status: "pendente" | "entregue";
  pago: boolean;
  forma_pagamento: string | null;
  data_entrega_prevista: string | null;
  data_entrega: string | null;
  created_at: string;
  itens: {
    produto: { nome: string; sabor: Sabor; preco_variavel: boolean };
    quantidade: number;
    subtotal: number;
  }[];
};

export type Venda = {
  tipo: "empadinha" | "empadao";
  cliente: string;
  produto: string;
  data: string;
  forma_pagamento: string | null;
  quantidade: number;
  peso: string;
  sabor: string;
  valor: number;
  entregue: boolean;
  pago: boolean;
};

export type MesFinanceiro = {
  mes: string;
  vendas: Venda[];
  despesas: Lancamento[];
  retiradas: Lancamento[];
  totalVendas: number;
  totalDespesas: number;
  totalRetiradas: number;
  aReceber: number;
  saldoAnterior: number;
  lucroBruto: number;
  lucroLiquido: number;
};

const NOMES_MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

const ROTULOS_SABOR: Record<Sabor, string> = {
  frango: "Frango",
  carne: "Carne",
  palmito: "Palmito",
  calabresa: "Calabresa",
  camarao: "Camarão",
};

// Timestamp -> dia no horario de Brasilia (o servidor roda em UTC).
export function diaEmBrasilia(dataIso: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(dataIso));
}

export function ehMes(valor: unknown): valor is string {
  return typeof valor === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(valor);
}

export function ehData(valor: string) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(valor);
}

// "2026-12" -> "Dez - 26", o nome das abas da planilha.
export function rotuloMes(mes: string) {
  const [ano, numero] = mes.split("-");
  return `${NOMES_MESES[Number(numero) - 1]} - ${ano.slice(2)}`;
}

export function somarMeses(mes: string, quantos: number) {
  const [ano, numero] = mes.split("-").map(Number);
  const total = ano * 12 + (numero - 1) + quantos;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

// Do primeiro instante do mes (inclusive) ao do mes seguinte (exclusive), no horario de
// Brasilia, para filtrar timestamps no banco. O Brasil nao tem horario de verao desde 2019.
export function limitesDoMes(mes: string) {
  return { inicio: `${mes}-01T00:00:00-03:00`, fim: `${somarMeses(mes, 1)}-01T00:00:00-03:00` };
}

// "1.234,56", "1234,56", "1234.56" ou "R$ 20" -> numero; qualquer outra coisa -> null.
export function lerValor(texto: string) {
  const limpo = texto.replace(/R\$/i, "").replace(/\s/g, "");
  if (/^-?(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(limpo)) {
    return Number(limpo.replace(/\./g, "").replace(",", "."));
  }
  return /^-?\d+\.\d{1,2}$/.test(limpo) ? Number(limpo) : null;
}

// "2", "2,35" ou "0.385" (ate 3 casas) -> numero maior que zero; qualquer outra coisa -> null.
export function lerQuantidade(texto: string) {
  const limpo = texto.trim();
  if (!/^\d+(?:[.,]\d{1,3})?$/.test(limpo)) return null;
  const quantidade = Number(limpo.replace(",", "."));
  return quantidade > 0 ? quantidade : null;
}

// A venda conta no dia da entrega combinada. O "entregue em" so entra sem ela: ele guarda o
// momento do clique, que pode vir dias depois da entrega.
export function dataDaVenda(pedido: Pick<PedidoVenda, "data_entrega_prevista" | "data_entrega" | "created_at">) {
  return pedido.data_entrega_prevista ?? diaEmBrasilia(pedido.data_entrega ?? pedido.created_at);
}

function formatarPesoProduto(nome: string, precoVariavel: boolean) {
  if (precoVariavel) return "Travessa";
  return extrairPesoDoNome(nome).replace(/^(\d+)(kg|g)$/, (_, numero, unidade) =>
    unidade === "kg" ? `${numero} Kg` : `${numero} g`,
  );
}

// Uma linha por item do pedido, como na planilha.
export function vendasDosPedidos(pedidos: PedidoVenda[]): Venda[] {
  return pedidos.flatMap((pedido) =>
    pedido.itens.map((item) => ({
      tipo: /^\s*empadinha/i.test(item.produto.nome) ? ("empadinha" as const) : ("empadao" as const),
      cliente: pedido.cliente,
      produto: item.produto.nome.trim(),
      data: dataDaVenda(pedido),
      forma_pagamento: pedido.forma_pagamento,
      quantidade: item.quantidade,
      peso: formatarPesoProduto(item.produto.nome, item.produto.preco_variavel),
      sabor: ROTULOS_SABOR[obterSaborEfetivo(item.produto)],
      valor: item.subtotal,
      entregue: pedido.status === "entregue",
      pago: pedido.pago,
    })),
  );
}

// Soma em centavos inteiros, para nao acumular erro de ponto flutuante.
function somar(valores: number[]) {
  return valores.reduce((total, valor) => total + Math.round(valor * 100), 0) / 100;
}

function porData<T extends { data: string }>(a: T, b: T) {
  return a.data.localeCompare(b.data);
}

// Fecha mes a mes, do inicial ate o atual (ou ate o ultimo com movimento, se houver entrega ja
// marcada para frente; no maximo um ano, para uma data digitada errada nao criar decadas de
// meses vazios). O que e anterior ao mes inicial ja esta no saldo inicial e fica de fora.
export function fecharMeses(dados: {
  mesInicial: string;
  mesAtual: string;
  saldoInicial: number;
  vendas: Venda[];
  lancamentos: Lancamento[];
}): MesFinanceiro[] {
  const { mesInicial, mesAtual } = dados;
  const base = mesAtual > mesInicial ? mesAtual : mesInicial;
  const ultimoMes = [...dados.vendas, ...dados.lancamentos]
    .map((item) => item.data.slice(0, 7))
    .reduce((maior, mes) => (mes > maior ? mes : maior), base);

  const limite = somarMeses(base, 12);
  const meses: MesFinanceiro[] = [];
  let saldo = dados.saldoInicial;

  for (let mes = mesInicial; mes <= ultimoMes && mes <= limite; mes = somarMeses(mes, 1)) {
    const doMes = (item: { data: string }) => item.data.startsWith(mes);
    const vendas = dados.vendas.filter(doMes).sort(porData);
    const lancamentos = dados.lancamentos.filter(doMes).sort(porData);
    const despesas = lancamentos.filter((item) => item.tipo === "despesa");
    const retiradas = lancamentos.filter((item) => item.tipo === "retirada");

    const totalVendas = somar(vendas.map((venda) => venda.valor));
    const totalDespesas = somar(despesas.map((item) => item.valor_total));
    const totalRetiradas = somar(retiradas.map((item) => item.valor_total));
    const lucroBruto = somar([saldo, totalVendas, -totalDespesas]);
    const lucroLiquido = somar([lucroBruto, -totalRetiradas]);

    meses.push({
      mes,
      vendas,
      despesas,
      retiradas,
      totalVendas,
      totalDespesas,
      totalRetiradas,
      aReceber: somar(vendas.filter((venda) => !venda.pago).map((venda) => venda.valor)),
      saldoAnterior: saldo,
      lucroBruto,
      lucroLiquido,
    });
    saldo = lucroLiquido;
  }

  return meses;
}
