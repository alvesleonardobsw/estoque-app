// Monta a planilha "Empadas Geral" a partir dos meses fechados, no layout que ja era usado a
// mao: uma aba por mes (mesmas colunas e cores), o Resultado, as
// Estatisticas por produto e as abas de grafico.

import { extrairPesoDoNome } from "./produtos";
import { rotuloMes, type Lancamento, type MesFinanceiro, type Venda } from "./financeiro";
import { dataExcel, letraColuna, novaAba, type Aba, type Borda, type Estilo, type Valor } from "./xlsx";

const MOEDA = '"R$" #,##0.00;-"R$" #,##0.00';
const DATA = "dd/mm/yyyy";
const PRIMEIRA_LINHA = 5;
const LINHAS_POR_MES = 77;

const ROTULOS_PAGAMENTO: Record<string, string> = {
  pix: "PIX",
  dinheiro: "DINHEIRO",
  credito: "CRÉDITO",
  debito: "DÉBITO",
};

const caixa = (borda: Borda) => ({ esquerda: borda, direita: borda, cima: borda, baixo: borda });

const TITULO: Estilo = { tamanho: 18, negrito: true, italico: true, cor: "0000FF", alinhamento: "center", borda: caixa("thick") };
const CABECALHO: Estilo = { negrito: true, italico: true, alinhamento: "center", borda: caixa("thick") };
const TEXTO: Estilo = { borda: caixa("double") };
const CENTRO: Estilo = { ...TEXTO, alinhamento: "center" };
const TOTAL: Estilo = { tamanho: 14, negrito: true, italico: true, alinhamento: "center", borda: caixa("thick") };

type Coluna = { letra: string; titulo: string; estilo: Estilo };

const coluna = (letra: string, titulo: string, formato?: string): Coluna => ({
  letra,
  titulo,
  estilo: formato === "texto" ? TEXTO : formato ? { ...CENTRO, formato } : CENTRO,
});

const DESPESAS = [
  coluna("C", "Produto", "texto"),
  coluna("D", "Data", DATA),
  coluna("E", "Pagamento"),
  coluna("F", "Quant."),
  coluna("G", "Valor Unitário", MOEDA),
  coluna("H", "Valor Total", MOEDA),
];
const EMPADINHAS = [
  coluna("K", "Cliente", "texto"),
  coluna("L", "Data", DATA),
  coluna("M", "Pagamento"),
  coluna("N", "Quant."),
  coluna("O", "Valor Total", MOEDA),
];
const EMPADOES = [
  coluna("R", "Cliente", "texto"),
  coluna("S", "Data", DATA),
  coluna("T", "Pagamento"),
  coluna("U", "Quant."),
  coluna("V", "Peso"),
  coluna("W", "Sabor"),
  coluna("X", "Valor Total", MOEDA),
];
const RETIRADAS = [
  coluna("Z", "Motivo", "texto"),
  coluna("AA", "Data", DATA),
  coluna("AB", "Pagamento"),
  coluna("AC", "Valor", MOEDA),
];

const LARGURAS = {
  A: 3, B: 4, C: 29, D: 12.5, E: 15, F: 11, G: 15, H: 17,
  I: 3.5, J: 4, K: 24, L: 12.5, M: 16.5, N: 11, O: 17,
  P: 5, Q: 4, R: 24, S: 12.5, T: 14.5, U: 11, V: 14.5, W: 15.5, X: 17,
  Y: 5, Z: 29, AA: 12.5, AB: 16, AC: 17,
};

const pagamento = (forma: string | null) => (forma ? (ROTULOS_PAGAMENTO[forma] ?? "") : "");

function escrever(aba: Aba, ref: string, valor?: Valor, estilo?: Estilo) {
  aba.celulas.set(ref, { valor, estilo });
}

// Faixa de celulas mescladas: o valor vai na primeira, o estilo em todas (senao a borda some).
function escreverFaixa(aba: Aba, letras: string[], linha: number, valor: Valor, estilo: Estilo) {
  letras.forEach((letra, i) => escrever(aba, `${letra}${linha}`, i === 0 ? valor : undefined, estilo));
  aba.mesclas.push(`${letras[0]}${linha}:${letras.at(-1)}${linha}`);
}

type LinhaTabela = { valores: (Valor | undefined)[]; amarelo?: boolean; naoPago?: boolean };

function escreverTabela(
  aba: Aba,
  tabela: { titulo: string; cor: string; colunas: Coluna[]; numeracao?: string; marca?: string },
  linhas: LinhaTabela[],
  totalLinhas: number,
) {
  const letras = tabela.colunas.map((item) => item.letra);
  escreverFaixa(aba, tabela.numeracao ? [tabela.numeracao, ...letras] : letras, 2, tabela.titulo, {
    ...TITULO,
    fundo: tabela.cor,
  });
  for (const { letra, titulo } of tabela.colunas) escrever(aba, `${letra}4`, titulo, CABECALHO);

  for (let i = 0; i < totalLinhas; i++) {
    const numero = PRIMEIRA_LINHA + i;
    const linha = linhas[i];
    if (tabela.numeracao) escrever(aba, `${tabela.numeracao}${numero}`, i + 1, CENTRO);
    tabela.colunas.forEach(({ letra, estilo }, c) => {
      escrever(aba, `${letra}${numero}`, linha?.valores[c], linha?.amarelo ? { ...estilo, fundo: "FFFF00" } : estilo);
    });
    if (linha?.naoPago && tabela.marca) {
      escrever(aba, `${tabela.marca}${numero}`, "NP", { negrito: true, cor: "FF0000", alinhamento: "center" });
    }
  }
}

function linhaDespesa(item: Lancamento, i: number): LinhaTabela {
  const numero = PRIMEIRA_LINHA + i;
  return {
    valores: [
      item.descricao,
      dataExcel(item.data),
      pagamento(item.forma_pagamento),
      item.quantidade,
      item.valor_unitario,
      { formula: `ROUND(F${numero}*G${numero},2)`, valor: item.valor_total },
    ],
  };
}

function linhaVenda(venda: Venda): LinhaTabela {
  const detalhes = venda.tipo === "empadao" ? [venda.peso, venda.sabor] : [];
  return {
    valores: [
      venda.cliente,
      dataExcel(venda.data),
      pagamento(venda.forma_pagamento),
      venda.quantidade,
      ...detalhes,
      venda.valor,
    ],
    amarelo: !venda.entregue,
    naoPago: !venda.pago,
  };
}

const somarQuantidade = (vendas: Venda[]) => vendas.reduce((total, venda) => total + venda.quantidade, 0);
const somarValor = (vendas: Venda[]) =>
  vendas.reduce((total, venda) => total + Math.round(venda.valor * 100), 0) / 100;

// Celulas de total da aba do mes, usadas tambem no Resultado e nos graficos.
type AbaMes = {
  aba: Aba;
  mes: MesFinanceiro;
  empadinhas: number;
  empadoes: number;
  ref: Record<"vendas" | "despesas" | "retiradas" | "empadinhas" | "empadoes" | "liquido", string>;
};

function montarAbaMes(mes: MesFinanceiro, liquidoAnterior: string | null): AbaMes {
  const aba = novaAba(rotuloMes(mes.mes));
  aba.larguras = LARGURAS;
  aba.alturas[2] = 26;
  aba.congelarLinhas = 4;

  const empadinhas = mes.vendas.filter((venda) => venda.tipo === "empadinha");
  const empadoes = mes.vendas.filter((venda) => venda.tipo === "empadao");
  // Sempre o tamanho de costume; so cresce se o mes tiver mais lancamentos do que cabe.
  const linhas = Math.max(LINHAS_POR_MES, empadinhas.length, empadoes.length, mes.despesas.length, mes.retiradas.length);
  const ultima = PRIMEIRA_LINHA + linhas - 1;

  escreverTabela(aba, { titulo: "DESPESAS", cor: "FF0000", colunas: DESPESAS, numeracao: "B" }, mes.despesas.map(linhaDespesa), linhas);
  escreverTabela(
    aba,
    { titulo: "VENDAS - EMPADINHA", cor: "00FF00", colunas: EMPADINHAS, numeracao: "J", marca: "P" },
    empadinhas.map(linhaVenda),
    linhas,
  );
  escreverTabela(
    aba,
    { titulo: "VENDAS - EMPADÃO", cor: "00FF00", colunas: EMPADOES, numeracao: "Q", marca: "Y" },
    empadoes.map(linhaVenda),
    linhas,
  );
  escreverTabela(
    aba,
    { titulo: "RETIRADAS", cor: "00FF00", colunas: RETIRADAS },
    mes.retiradas.map((item) => ({
      valores: [item.descricao, dataExcel(item.data), pagamento(item.forma_pagamento), item.valor_total],
    })),
    linhas,
  );

  const total = ultima + 2;
  const soma = (letra: string, valor: number): Valor => ({
    formula: `SUM(${letra}${PRIMEIRA_LINHA}:${letra}${ultima})`,
    valor,
  });
  aba.alturas[total] = 22;
  escrever(aba, `H${total}`, soma("H", mes.totalDespesas), { ...TOTAL, fundo: "FF0000", formato: MOEDA });
  escrever(aba, `N${total}`, soma("N", somarQuantidade(empadinhas)), { ...TOTAL, fundo: "CCCCCC" });
  escrever(aba, `O${total}`, soma("O", somarValor(empadinhas)), { ...TOTAL, fundo: "00FF00", formato: MOEDA });
  escrever(aba, `U${total}`, soma("U", somarQuantidade(empadoes)), { ...TOTAL, fundo: "CCCCCC" });
  escrever(aba, `X${total}`, soma("X", somarValor(empadoes)), { ...TOTAL, fundo: "00FF00", formato: MOEDA });
  escreverFaixa(aba, ["AA", "AB"], total, "TOTAL:", { ...TOTAL, fundo: "FF00FF" });
  escrever(aba, `AC${total}`, soma("AC", mes.totalRetiradas), { ...TOTAL, fundo: "FF00FF", formato: MOEDA });

  const [bruto, liquido, anterior] = [total + 3, total + 8, total + 12];
  const quadro = (linha: number, titulo: string, valor: Valor, cores: Estilo) => {
    aba.alturas[linha] = 28;
    const estilo: Estilo = { negrito: true, italico: true, borda: caixa("thick"), ...cores };
    escrever(aba, `C${linha}`, titulo, { ...estilo, tamanho: 15 });
    escreverFaixa(aba, ["D", "E", "F"], linha, valor, { ...estilo, tamanho: 20, formato: MOEDA, alinhamento: "center" });
  };
  quadro(
    bruto,
    "LUCRO BRUTO",
    { formula: `(O${total}+X${total}+D${anterior})-H${total}`, valor: mes.lucroBruto },
    { fundo: "4A86E8", cor: "FFFFFF" },
  );
  quadro(liquido, "LUCRO LIQUIDO", { formula: `D${bruto}-AC${total}`, valor: mes.lucroLiquido }, { fundo: "E6B8AF" });
  quadro(
    anterior,
    "SALDO ANTERIOR",
    liquidoAnterior ? { formula: liquidoAnterior, valor: mes.saldoAnterior } : mes.saldoAnterior,
    {},
  );

  const vendas: Estilo = { negrito: true, italico: true, tamanho: 14, fundo: "00FFFF", borda: caixa("thick"), alinhamento: "center" };
  escreverFaixa(aba, ["N", "O"], bruto, "TOTAL DE VENDAS:", vendas);
  escreverFaixa(aba, ["P", "Q", "R"], bruto, { formula: `O${total}+X${total}`, valor: mes.totalVendas }, { ...vendas, formato: MOEDA });
  escrever(aba, `J${bruto}`, undefined, { fundo: "FFFF00", borda: caixa("thick") });
  escrever(aba, `K${bruto}`, "NÃO ENTREGUE", { negrito: true });
  escrever(aba, `J${bruto + 2}`, "NP", { negrito: true, cor: "FF0000", alinhamento: "center" });
  escrever(aba, `K${bruto + 2}`, "NÃO PAGOU", { negrito: true });

  const ref = (celula: string) => `'${aba.nome}'!${celula}`;
  return {
    aba,
    mes,
    empadinhas: somarQuantidade(empadinhas),
    empadoes: somarQuantidade(empadoes),
    ref: {
      vendas: ref(`P${bruto}`),
      despesas: ref(`H${total}`),
      retiradas: ref(`AC${total}`),
      empadinhas: ref(`N${total}`),
      empadoes: ref(`U${total}`),
      liquido: ref(`D${liquido}`),
    },
  };
}

type Total = "vendas" | "despesas" | "retiradas" | "empadinhas" | "empadoes";

function valorTotal(item: AbaMes, total: Total) {
  if (total === "empadinhas" || total === "empadoes") return item[total];
  return { vendas: item.mes.totalVendas, despesas: item.mes.totalDespesas, retiradas: item.mes.totalRetiradas }[total];
}

const centavos = (valor: number) => Math.round(valor * 100) / 100;

function montarResultado(meses: AbaMes[]): Aba {
  const aba = novaAba("Resultado");
  aba.larguras = { A: 5, B: 46, C: 28, D: 5, E: 5, F: 50, G: 16 };

  const totais = Object.fromEntries(
    (["vendas", "despesas", "retiradas", "empadinhas", "empadoes"] as const).map((total) => [
      total,
      centavos(meses.reduce((acumulado, item) => acumulado + valorTotal(item, total), 0)),
    ]),
  ) as Record<Total, number>;
  // Uma referencia por mes; "+" em vez de SUM porque as abas podem ter alturas diferentes.
  const somaMeses = (total: Total): Valor => ({
    formula: meses.map((item) => item.ref[total]).join("+"),
    valor: totais[total],
  });
  const saldoInicial = meses[0].mes.saldoAnterior;
  const lucro = centavos(totais.vendas - totais.despesas);
  const saldo = centavos(saldoInicial + lucro - totais.retiradas);

  const quadro = (letras: [string, string], linha: number, titulo: string, valor: Valor, cores: Estilo) => {
    const estilo: Estilo = { negrito: true, tamanho: 20, borda: caixa("thick"), ...cores };
    aba.alturas[linha] = 30;
    escrever(aba, `${letras[0]}${linha}`, titulo, { ...estilo, formato: undefined });
    escrever(aba, `${letras[1]}${linha}`, valor, { ...estilo, alinhamento: "center" });
  };
  const dinheiro = (linha: number, titulo: string, valor: Valor, fundo: string) =>
    quadro(["B", "C"], linha, titulo, valor, { fundo, formato: MOEDA });

  dinheiro(4, "TOTAL DE VENDAS", somaMeses("vendas"), "00FF00");
  dinheiro(6, "TOTAL DE DESPESAS", somaMeses("despesas"), "FF0000");
  dinheiro(8, "TOTAL DE LUCRO", { formula: "C4-C6", valor: lucro }, "00FFFF");
  dinheiro(10, "RETIRADAS", somaMeses("retiradas"), "E6B8AF");
  dinheiro(12, "SALDO INICIAL", saldoInicial, "FFFFFF");
  dinheiro(14, "SALDO", { formula: "C12+C8-C10", valor: saldo }, "FF00FF");
  quadro(["F", "G"], 4, "QUANT. DE EMPADINHAS", somaMeses("empadinhas"), { fundo: "6D9EEB", cor: "FFFFFF" });
  quadro(["F", "G"], 6, "QUANT. DE EMPADÃO", somaMeses("empadoes"), { fundo: "6D9EEB", cor: "FFFFFF" });

  const linhas = [4, 6, 8, 10, 14];
  const refs = (letra: string) => `(${linhas.map((linha) => `Resultado!$${letra}$${linha}`).join(",")})`;
  aba.graficos.push({
    titulo: "RESULTADO",
    categorias: { ref: refs("B"), valores: ["TOTAL DE VENDAS", "TOTAL DE DESPESAS", "TOTAL DE LUCRO", "RETIRADAS", "SALDO"] },
    valores: { ref: refs("C"), valores: [totais.vendas, totais.despesas, lucro, totais.retiradas, saldo], formato: MOEDA },
    de: [1, 15],
    ate: [7, 36],
  });
  return aba;
}

function montarAbaGrafico(nome: string, titulo: string, total: Total, meses: AbaMes[], formato: string): Aba {
  const aba = novaAba(nome);
  aba.larguras = { A: 4, B: 16, C: 20 };
  escreverFaixa(aba, ["B", "C"], 2, titulo, { negrito: true, tamanho: 13, alinhamento: "center", borda: caixa("thick") });
  meses.forEach((item, i) => {
    escrever(aba, `B${4 + i}`, item.aba.nome, CENTRO);
    escrever(aba, `C${4 + i}`, { formula: item.ref[total], valor: valorTotal(item, total) }, { ...CENTRO, formato });
  });
  const ultima = 3 + meses.length;
  aba.graficos.push({
    titulo,
    categorias: { ref: `'${nome}'!$B$4:$B$${ultima}`, valores: meses.map((item) => item.aba.nome) },
    valores: { ref: `'${nome}'!$C$4:$C$${ultima}`, valores: meses.map((item) => valorTotal(item, total)), formato },
    de: [4, 1],
    ate: [16, 23],
  });
  return aba;
}

const TODOS_MESES = "Todos os meses";
const GRUPOS = [
  { tipo: "empadao", rotulo: "Todos os empadões" },
  { tipo: "empadinha", rotulo: "Todas as empadinhas" },
] as const;

// Peso em gramas, para listar 200g, 350g, 500g, 1kg; sem peso no nome (travessa) vai no fim.
function gramas(produto: string) {
  const peso = extrairPesoDoNome(produto);
  return peso ? parseInt(peso) * (peso.endsWith("kg") ? 1000 : 1) : Infinity;
}

function compararProdutos(a: Venda, b: Venda) {
  const [pesoA, pesoB] = [gramas(a.produto), gramas(b.produto)];
  return (
    a.sabor.localeCompare(b.sabor, "pt-BR") ||
    (pesoA === pesoB ? 0 : pesoA - pesoB) ||
    a.produto.localeCompare(b.produto, "pt-BR")
  );
}

// Escolhe-se produto e mes nas listas e as formulas buscam o resultado nas tabelas ao lado.
// Usa todas as vendas do sistema, inclusive as de antes do mes inicial do controle.
function montarEstatisticas(vendas: Venda[], mesAtual: string): Aba {
  const aba = novaAba("Estatísticas");
  const meses = [...new Set([mesAtual, ...vendas.map((venda) => venda.data.slice(0, 7))])].sort().reverse();

  // Cada grupo e seguido dos seus produtos, para a soma do grupo ser um intervalo so.
  const linhas = GRUPOS.flatMap(({ tipo, rotulo }) => {
    const doGrupo = vendas.filter((venda) => venda.tipo === tipo);
    const produtos = [...new Map(doGrupo.map((venda) => [venda.produto, venda])).values()].sort(compararProdutos);
    return [
      { rotulo, vendas: doGrupo, produtos: produtos.length },
      ...produtos.map(({ produto }) => ({
        rotulo: produto,
        vendas: doGrupo.filter((venda) => venda.produto === produto),
        produtos: null,
      })),
    ];
  });

  const colunas = [TODOS_MESES, ...meses.map(rotuloMes)].map((titulo, i) => ({ titulo, letra: letraColuna(6 + i) }));
  const [primeiraColuna, ultimaColuna] = [colunas[0].letra, colunas.at(-1)!.letra];
  aba.larguras = { A: 3, B: 27, C: 38, D: 5, E: 38 };
  for (const { letra } of colunas) aba.larguras[letra] = 13;
  aba.larguras[primeiraColuna] = 18;

  const tabela = (inicio: number, titulo: string, formato: string, somar: (itens: Venda[]) => number) => {
    escreverFaixa(aba, ["E", ...colunas.map((item) => item.letra)], inicio, titulo, { ...TITULO, tamanho: 14, fundo: "00FF00" });
    aba.alturas[inicio] = 24;
    escrever(aba, `E${inicio + 1}`, "Produto", CABECALHO);
    for (const { letra, titulo: mes } of colunas) escrever(aba, `${letra}${inicio + 1}`, mes, CABECALHO);

    linhas.forEach((linha, i) => {
      const numero = inicio + 2 + i;
      aba.alturas[numero] = 24;
      const destaque: Estilo = linha.produtos === null ? {} : { negrito: true, fundo: "CCCCCC" };
      escrever(aba, `E${numero}`, linha.rotulo, { ...TEXTO, ...destaque });
      colunas.forEach(({ letra }, c) => {
        const valor = somar(c === 0 ? linha.vendas : linha.vendas.filter((venda) => venda.data.startsWith(meses[c - 1])));
        const formula =
          c === 0
            ? `SUM(${colunas[1].letra}${numero}:${ultimaColuna}${numero})`
            : linha.produtos
              ? `SUM(${letra}${numero + 1}:${letra}${numero + linha.produtos})`
              : null;
        escrever(aba, `${letra}${numero}`, formula ? { formula, valor } : valor, { ...CENTRO, ...destaque, formato });
      });
    });
    return { primeira: inicio + 2, ultima: inicio + 1 + linhas.length };
  };
  const quantidades = tabela(2, "QUANTIDADE VENDIDA", '0;-0;"-"', somarQuantidade);
  const valores = tabela(quantidades.ultima + 3, "VALOR VENDIDO", `${MOEDA};"-"`, somarValor);

  const produtos = `$E$${quantidades.primeira}:$E$${quantidades.ultima}`;
  const titulosMeses = `$${primeiraColuna}$3:$${ultimaColuna}$3`;
  const buscar = ({ primeira, ultima }: typeof quantidades, valor: number): Valor => ({
    formula: `IFERROR(INDEX($${primeiraColuna}$${primeira}:$${ultimaColuna}$${ultima},MATCH($C$4,${produtos},0),MATCH($C$5,${titulosMeses},0)),"")`,
    valor,
  });

  escreverFaixa(aba, ["B", "C"], 2, "ESTATÍSTICAS", { ...TITULO, fundo: "00FF00" });
  const quadro = (linha: number, titulo: string, valor: Valor, cores: Estilo) => {
    const estilo: Estilo = { negrito: true, tamanho: 13, borda: caixa("thick"), ...cores };
    escrever(aba, `B${linha}`, titulo, { ...estilo, tamanho: 13, formato: undefined });
    escrever(aba, `C${linha}`, valor, { ...estilo, alinhamento: "center" });
  };
  // Comeca em "todos os empadoes" do mes atual.
  const iniciais = linhas[0].vendas.filter((venda) => venda.data.startsWith(mesAtual));
  // Formato texto ("@"): sem ele o Excel troca "Nov - 26" por uma data ao escolher na lista.
  quadro(4, "PRODUTO", linhas[0].rotulo, { fundo: "FFF2CC", formato: "@" });
  quadro(5, "MÊS", rotuloMes(mesAtual), { fundo: "FFF2CC", formato: "@" });
  quadro(7, "QUANT. VENDIDA", buscar(quantidades, somarQuantidade(iniciais)), { fundo: "6D9EEB", cor: "FFFFFF", tamanho: 18 });
  quadro(8, "VALOR VENDIDO", buscar(valores, somarValor(iniciais)), { fundo: "00FFFF", tamanho: 18, formato: MOEDA });
  escrever(aba, "B10", "Clique no produto ou no mês e escolha na setinha ao lado.", { italico: true });
  escrever(aba, "B11", "Conta os pedidos do sistema, entregues ou não.", { italico: true });

  aba.listas.push({ celula: "C4", opcoes: produtos }, { celula: "C5", opcoes: titulosMeses });
  return aba;
}

// "vendas" sao todas as do sistema; "meses" tem so as do mes inicial em diante.
export function montarPlanilha(meses: MesFinanceiro[], vendas: Venda[], mesAtual: string): Aba[] {
  if (meses.length === 0) throw new Error("Nenhum mes para gerar a planilha.");

  const abasMes: AbaMes[] = [];
  for (const mes of meses) abasMes.push(montarAbaMes(mes, abasMes.at(-1)?.ref.liquido ?? null));

  return [
    ...abasMes.map((item) => item.aba),
    montarResultado(abasMes),
    montarEstatisticas(vendas, mesAtual),
    montarAbaGrafico("Grafico Quant.", "EMPADÕES VENDIDOS", "empadoes", abasMes, "0"),
    montarAbaGrafico("Grafico Vendas R$", "VENDAS R$", "vendas", abasMes, MOEDA),
    montarAbaGrafico("Grafico Despesas", "DESPESAS R$", "despesas", abasMes, MOEDA),
    montarAbaGrafico("Grafico Retiradas R$", "RETIRADAS R$", "retiradas", abasMes, MOEDA),
  ];
}
