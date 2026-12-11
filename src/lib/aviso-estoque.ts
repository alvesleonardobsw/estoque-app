// Aviso de estoque no Telegram: compara uma foto do estoque antes e depois de uma operacao
// e monta a mensagem so com os produtos que mudaram.
// "Disponivel" e o estoque atual menos o que ja esta prometido em pedidos pendentes
// (o estoque so e baixado na entrega), o mesmo calculo do cardapio.

export type ProdutoFoto = { id: string; nome: string; estoque_atual: number };
export type ItemPendente = { produto_id: string; quantidade: number };

export type SituacaoProduto = { nome: string; estoque: number; disponivel: number };
export type FotoEstoque = Map<string, SituacaoProduto>;

export type MudancaEstoque = {
  nome: string;
  antes: { estoque: number; disponivel: number };
  depois: { estoque: number; disponivel: number };
};

export function montarFotoEstoque(produtos: ProdutoFoto[], pendentes: ItemPendente[]): FotoEstoque {
  const reservado = new Map<string, number>();
  for (const item of pendentes) {
    reservado.set(item.produto_id, (reservado.get(item.produto_id) ?? 0) + item.quantidade);
  }

  const foto: FotoEstoque = new Map();
  for (const produto of produtos) {
    foto.set(produto.id, {
      nome: produto.nome,
      estoque: produto.estoque_atual,
      disponivel: produto.estoque_atual - (reservado.get(produto.id) ?? 0),
    });
  }
  return foto;
}

// Produto novo conta como se antes tivesse 0; produto que sumiu (excluido/inativado) fica de fora.
export function mudancasEstoque(antes: FotoEstoque, depois: FotoEstoque): MudancaEstoque[] {
  const mudancas: MudancaEstoque[] = [];
  for (const [id, atual] of depois) {
    const anterior = antes.get(id) ?? { estoque: 0, disponivel: 0 };
    if (anterior.estoque === atual.estoque && anterior.disponivel === atual.disponivel) continue;
    mudancas.push({
      nome: atual.nome,
      antes: { estoque: anterior.estoque, disponivel: anterior.disponivel },
      depois: { estoque: atual.estoque, disponivel: atual.disponivel },
    });
  }
  return mudancas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

function valor(rotulo: string, antes: number, depois: number) {
  return antes === depois ? `${rotulo} ${depois}` : `${rotulo} ${antes} → ${depois}`;
}

function alertaFalta(disponivel: number) {
  return disponivel < 0 ? ` ⚠️ faltam ${-disponivel}` : "";
}

// Texto puro (sem Markdown) para nao precisar escapar nomes de produto.
export function mensagemAvisoEstoque(motivo: string, mudancas: MudancaEstoque[]) {
  if (mudancas.length === 0) return null;

  const linhas = mudancas.map((m) => {
    const partes = [
      valor("estoque", m.antes.estoque, m.depois.estoque),
      valor("disponível", m.antes.disponivel, m.depois.disponivel),
    ];
    return `• ${m.nome}: ${partes.join(" · ")}${alertaFalta(m.depois.disponivel)}`;
  });

  return [`📦 Estoque atualizado: ${motivo}`, "", ...linhas].join("\n");
}

// Resposta ao comando /estoque no grupo: todos os produtos, em ordem alfabetica.
export function mensagemEstoqueCompleto(foto: FotoEstoque, quando: string) {
  const produtos = [...foto.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const linhas =
    produtos.length === 0
      ? ["Nenhum produto com estoque controlado."]
      : produtos.map(
          (p) => `• ${p.nome}: estoque ${p.estoque} · disponível ${p.disponivel}${alertaFalta(p.disponivel)}`,
        );

  return [`📦 Estoque completo (${quando})`, "", ...linhas].join("\n");
}
