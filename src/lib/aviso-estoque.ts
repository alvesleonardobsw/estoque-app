import { interpretarNome, ordemSabor } from "@/lib/cardapio";

// Mensagens de estoque do Telegram: o aviso do que mudou depois de uma operacao e o
// estoque completo do comando /estoque. Os produtos vem agrupados por tipo e tamanho,
// como no cardapio ("EMPADÃO 500G:" e embaixo um sabor por linha). Empadinhas ficam de fora.
// "Disponivel" e o estoque atual menos o que ja esta prometido em pedidos pendentes
// (o estoque so e baixado na entrega), o mesmo calculo do cardapio.
// O texto sai em HTML (parse_mode do Telegram): todo nome de produto passa por escaparHtml.

export type ProdutoFoto = { id: string; nome: string; estoque_atual: number };
export type ItemPendente = { produto_id: string; quantidade: number };

export type SituacaoProduto = { nome: string; estoque: number; disponivel: number };
export type FotoEstoque = Map<string, SituacaoProduto>;

export type MudancaEstoque = {
  nome: string;
  antes: { estoque: number; disponivel: number };
  depois: { estoque: number; disponivel: number };
};

function semAcento(valor: string) {
  return valor.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function ehEmpadinha(nome: string) {
  return semAcento(nome.trim()).startsWith("empadinha");
}

export function montarFotoEstoque(produtos: ProdutoFoto[], pendentes: ItemPendente[]): FotoEstoque {
  const reservado = new Map<string, number>();
  for (const item of pendentes) {
    reservado.set(item.produto_id, (reservado.get(item.produto_id) ?? 0) + item.quantidade);
  }

  const foto: FotoEstoque = new Map();
  for (const produto of produtos) {
    if (ehEmpadinha(produto.nome)) continue;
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
  return mudancas;
}

export function escaparHtml(texto: string) {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Agrupa linhas por tipo + tamanho ("Empadão 500g"), do menor para o maior, sabores na ordem
// do cardapio. Nome fora do padrao "<tipo> de <sabor> <peso>" vai para "Outros" com o nome inteiro.
function blocosPorTamanho(itens: { nome: string; texto: string }[]) {
  const blocos = new Map<string, { titulo: string; gramas: number; linhas: { sabor: string; texto: string }[] }>();

  for (const item of itens) {
    const info = interpretarNome(item.nome);
    const titulo = info ? `${info.tipo} ${info.tamanho}` : "Outros";
    const bloco = blocos.get(titulo) ?? { titulo, gramas: info?.gramas ?? Infinity, linhas: [] };
    bloco.linhas.push({ sabor: info ? info.sabor.toLocaleLowerCase("pt-BR") : item.nome, texto: item.texto });
    blocos.set(titulo, bloco);
  }

  return [...blocos.values()]
    .sort((a, b) => a.gramas - b.gramas || a.titulo.localeCompare(b.titulo, "pt-BR"))
    .map((bloco) =>
      [
        `<b>${escaparHtml(bloco.titulo.toLocaleUpperCase("pt-BR"))}:</b>`,
        ...bloco.linhas
          .sort((a, b) => ordemSabor(a.sabor) - ordemSabor(b.sabor) || a.sabor.localeCompare(b.sabor, "pt-BR"))
          .map((linha) => `${escaparHtml(linha.sabor)} ${linha.texto}`),
      ].join("\n"),
    )
    .join("\n\n");
}

function setaOuValor(antes: number, depois: number) {
  return antes === depois ? `${depois}` : `${antes} → ${depois}`;
}

type Numeros = { estoque: number; disponivel: number };

// Complemento do numero do estoque: so aparece quando ha pedidos pendentes segurando parte dele.
// No aviso, a seta do disponivel so aparece se o reservado mudou (pedido novo/editado/excluido);
// se estoque e disponivel andaram juntos, a seta do estoque ja diz tudo.
function complementoDisponivel(depois: Numeros, antes: Numeros = depois) {
  const { estoque, disponivel } = depois;
  if (disponivel < 0) return ` (⚠️ faltam ${-disponivel})`;
  const reservadoMudou = antes.estoque - antes.disponivel !== estoque - disponivel;
  if (reservadoMudou) return ` (disponível ${setaOuValor(antes.disponivel, disponivel)})`;
  if (disponivel !== estoque) return ` (${disponivel} ${disponivel === 1 ? "disponível" : "disponíveis"})`;
  return "";
}

export function mensagemAvisoEstoque(motivo: string, mudancas: MudancaEstoque[]) {
  if (mudancas.length === 0) return null;

  const corpo = blocosPorTamanho(
    mudancas.map((m) => ({
      nome: m.nome,
      texto:
        setaOuValor(m.antes.estoque, m.depois.estoque) + complementoDisponivel(m.depois, m.antes),
    })),
  );

  return `📦 <b>Estoque atualizado</b>: ${escaparHtml(motivo)}\n\n${corpo}`;
}

// Resposta ao comando /estoque no grupo.
export function mensagemEstoqueCompleto(foto: FotoEstoque, quando: string) {
  const produtos = [...foto.values()];
  const corpo =
    produtos.length === 0
      ? "Nenhum produto com estoque controlado."
      : blocosPorTamanho(
          produtos.map((p) => ({ nome: p.nome, texto: `${p.estoque}${complementoDisponivel(p)}` })),
        );

  return `📦 <b>Estoque completo</b> (${escaparHtml(quando)})\n\n${corpo}`;
}
