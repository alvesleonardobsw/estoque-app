"use client";

import { useMemo, useState } from "react";
import { useActionState } from "react";
import Link from "next/link";
import { salvarPedido } from "./actions";
import { TrashIcon } from "@/components/action-icons";
import { urlPedidos, type FiltroStatus } from "@/lib/url-pedidos";
import { faltasNoPedido, type Disponibilidade, type FaltaNoPedido } from "@/lib/estoque";
import { calcularTravessa, formatarPeso, lerPeso, nomeProdutoKg, pesoInvalido, precoKgTravessa } from "@/lib/travessa";

type ClienteOption = {
  id: string;
  nome: string;
};

type ProdutoOption = {
  id: string;
  nome: string;
  sabor: "frango" | "carne" | "palmito" | "calabresa" | "camarao";
  preco: number;
  preco_variavel: boolean;
  estoque_atual: number;
};

type Sabor = "frango" | "carne" | "palmito" | "calabresa" | "camarao";

type ItemForm = {
  sabor: Sabor | "";
  produto_id: string;
  quantidade: number;
  // Travessa (preco_variavel): pesos digitados em kg, ex.: "3,750".
  peso_travessa: string;
  peso_total: string;
  // Travessa de antes do calculo por peso: mantem este valor se os pesos ficarem vazios.
  valor_antigo: number | null;
};

type PedidoEdicaoItem = {
  produto_id: string;
  quantidade: number;
  preco_unitario: number;
  peso_travessa: number | null;
  peso_total: number | null;
};

type PedidoEdicao = {
  id: string;
  cliente_id: string;
  data_entrega_prevista: string | null;
  itens: PedidoEdicaoItem[];
};

const ITEM_VAZIO: ItemForm = {
  sabor: "",
  produto_id: "",
  quantidade: 1,
  peso_travessa: "",
  peso_total: "",
  valor_antigo: null,
};

const initialState = {
  ok: false,
  message: "",
};

function normalizarTexto(valor: string) {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function inferirSaborDoNome(nomeProduto: string): Sabor | "" {
  const nome = normalizarTexto(nomeProduto);
  if (nome.includes("camarao")) return "camarao";
  if (nome.includes("calabresa")) return "calabresa";
  if (nome.includes("palmito")) return "palmito";
  if (nome.includes("carne")) return "carne";
  if (nome.includes("frango")) return "frango";
  return "";
}

function pesoParaCampo(peso: number | null) {
  return peso === null ? "" : peso.toFixed(3).replace(".", ",");
}

function formatarMoeda(valor: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor);
}

function contaTravessa(item: ItemForm, precoKg: number | null) {
  const pesoTravessa = lerPeso(item.peso_travessa);
  const pesoTotal = lerPeso(item.peso_total);
  if (pesoTravessa === null || pesoTotal === null || precoKg === null) return null;
  return calcularTravessa(pesoTravessa, pesoTotal, precoKg);
}

// Travessa antiga sem pesos novos: o pedido pode ser salvo com o valor que ja tinha.
function mantemValorAntigo(item: ItemForm) {
  return item.valor_antigo !== null && !item.peso_travessa.trim() && !item.peso_total.trim();
}

function descreverFalta(falta: FaltaNoPedido) {
  if (falta.reservado === 0) {
    return `So tem ${falta.disponivel} em estoque. Faltam ${falta.falta}.`;
  }
  return `So tem ${falta.disponivel} livre(s): ${Math.max(0, falta.estoque)} em estoque, ${falta.reservado} ja reservado(s) em outros pedidos pendentes. Faltam ${falta.falta}.`;
}

function obterSaborProduto(produto: ProdutoOption): Sabor {
  const inferido = inferirSaborDoNome(produto.nome);
  if (produto.sabor !== "frango") return produto.sabor;
  if (inferido && inferido !== "frango") return inferido;
  return produto.sabor;
}

function CamposTravessa({
  item,
  nomeProduto,
  precoKg,
  onChange,
}: {
  item: ItemForm;
  nomeProduto: string;
  precoKg: number | null;
  onChange: (pesos: Partial<Pick<ItemForm, "peso_travessa" | "peso_total" | "quantidade">>) => void;
}) {
  const conta = contaTravessa(item, precoKg);
  const valorAntigo = mantemValorAntigo(item);
  const pesoTravessa = lerPeso(item.peso_travessa);
  const pesoTotal = lerPeso(item.peso_total);
  const algumInvalido = pesoInvalido(item.peso_travessa) || pesoInvalido(item.peso_total);
  const totalPequeno = pesoTravessa !== null && pesoTotal !== null && pesoTotal <= pesoTravessa;

  const campos = [
    { rotulo: "Peso da travessa (kg)", chave: "peso_travessa", exemplo: "Ex.: 1,250" },
    { rotulo: "Peso total (kg)", chave: "peso_total", exemplo: "Ex.: 3,750" },
  ] as const;

  return (
    <div className="space-y-2 md:col-span-4">
      <div className="grid max-w-md grid-cols-2 gap-2">
        {campos.map(({ rotulo, chave, exemplo }) => (
          <label key={chave} className="flex flex-col gap-1 text-sm">
            {rotulo}
            <input
              type="text"
              inputMode="decimal"
              required={chave === "peso_travessa" && !valorAntigo}
              value={item[chave]}
              onChange={(event) => onChange({ [chave]: event.target.value, quantidade: 1 })}
              className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 outline-none ring-primary/40 focus:ring"
              placeholder={exemplo}
            />
          </label>
        ))}
      </div>

      {precoKg === null ? (
        <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
          Cadastre o produto &quot;{nomeProdutoKg(nomeProduto)}&quot; com preco para calcular a travessa.
        </p>
      ) : (
        <p className="text-xs text-foreground/70">
          Peso liquido: {conta ? formatarPeso(conta.pesoLiquido) : "-"} x {formatarMoeda(precoKg)}/kg ={" "}
          <span className="font-semibold text-primary">{conta ? formatarMoeda(conta.valor) : "-"}</span>
        </p>
      )}

      {algumInvalido ? (
        <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
          Informe os pesos em kg, com ate 3 casas (ex.: 3,750).
        </p>
      ) : totalPequeno ? (
        <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
          O peso total precisa ser maior que o peso da travessa.
        </p>
      ) : valorAntigo ? (
        <p className="text-xs text-foreground/70">
          Pedido antigo, sem pesos: sem preencher, continua valendo {formatarMoeda(item.valor_antigo ?? 0)}.
        </p>
      ) : pesoTotal === null ? (
        <p className="text-xs text-foreground/70">
          Ainda nao pesou? Salve sem o peso total e edite o pedido depois. Ate la, a travessa fica sem valor.
        </p>
      ) : null}
    </div>
  );
}

export function PedidoForm({
  clientes,
  produtos,
  disponibilidade,
  pedidoEdicao,
  mostrarCancelarNovo,
  statusFiltro,
  mesFiltro,
}: {
  clientes: ClienteOption[];
  produtos: ProdutoOption[];
  // Estoque e reserva de outros pendentes por produto, so para os que controlam estoque.
  disponibilidade: Record<string, Disponibilidade>;
  pedidoEdicao: PedidoEdicao | null;
  mostrarCancelarNovo: boolean;
  // Filtro da lista, para voltar a ele depois de salvar ou cancelar.
  statusFiltro: FiltroStatus;
  mesFiltro: string;
}) {
  const [state, formAction, isPending] = useActionState(salvarPedido, initialState);
  const emEdicao = Boolean(pedidoEdicao);
  const itensIniciais: ItemForm[] =
    pedidoEdicao?.itens.length
      ? pedidoEdicao.itens.map((item) => {
          const produto = produtos.find((produtoAtual) => produtoAtual.id === item.produto_id);
          return {
            produto_id: item.produto_id,
            quantidade: item.quantidade,
            peso_travessa: pesoParaCampo(item.peso_travessa),
            peso_total: pesoParaCampo(item.peso_total),
            valor_antigo: produto?.preco_variavel && item.peso_travessa === null ? item.preco_unitario : null,
            sabor: produto ? obterSaborProduto(produto) : "",
          };
        })
      : [ITEM_VAZIO];
  const [itens, setItens] = useState<ItemForm[]>(
    itensIniciais,
  );
  const [clienteId, setClienteId] = useState(pedidoEdicao?.cliente_id ?? "");

  // Depois de criar o pedido, o navegador limpa os campos visiveis, mas os itens ficam
  // no estado e seriam reenviados no proximo pedido. Zera tudo junto.
  const [estadoAnterior, setEstadoAnterior] = useState(state);
  if (state !== estadoAnterior) {
    setEstadoAnterior(state);
    if (state.ok && !emEdicao) {
      setItens([ITEM_VAZIO]);
      setClienteId("");
    }
  }

  const produtosPorId = useMemo(() => {
    return new Map(produtos.map((produto) => [produto.id, produto]));
  }, [produtos]);

  const itensValidos = useMemo(() => {
    return itens
      .filter((item) => item.produto_id && item.quantidade > 0)
      .map((item) => {
        const travessa = Boolean(produtosPorId.get(item.produto_id)?.preco_variavel);
        return {
          produto_id: item.produto_id,
          quantidade: item.quantidade,
          peso_travessa: travessa ? item.peso_travessa : "",
          peso_total: travessa ? item.peso_total : "",
        };
      });
  }, [itens, produtosPorId]);

  const faltas = useMemo(
    () => faltasNoPedido(itensValidos, disponibilidade),
    [itensValidos, disponibilidade],
  );

  const totalEstimado = useMemo(() => {
    return itens.reduce((acc, item) => {
      const produto = produtosPorId.get(item.produto_id);
      if (!produto) return acc;
      if (!produto.preco_variavel) return acc + produto.preco * item.quantidade;
      const preco = mantemValorAntigo(item)
        ? (item.valor_antigo ?? 0)
        : (contaTravessa(item, precoKgTravessa(produto.nome, produtos))?.valor ?? 0);
      return acc + preco * item.quantidade;
    }, 0);
  }, [itens, produtos, produtosPorId]);

  function atualizarItem(index: number, novoItem: ItemForm) {
    setItens((atual) => atual.map((item, i) => (i === index ? novoItem : item)));
  }

  function adicionarItem() {
    setItens((atual) => [...atual, ITEM_VAZIO]);
  }

  function removerItem(index: number) {
    setItens((atual) => (atual.length === 1 ? atual : atual.filter((_, i) => i !== index)));
  }

  return (
    <form action={formAction} className="space-y-4 rounded-xl border border-black/10 bg-surface p-4">
      <h2 className="text-lg font-medium">{emEdicao ? "Editar pedido" : "Novo pedido"}</h2>
      <input type="hidden" name="pedido_id" value={pedidoEdicao?.id ?? ""} />
      <input type="hidden" name="status_filtro" value={statusFiltro} />
      <input type="hidden" name="mes_filtro" value={mesFiltro} />

      <label className="flex max-w-lg flex-col gap-1 text-sm">
        Cliente
        <select
          name="cliente_id"
          required
          value={clienteId}
          onChange={(event) => setClienteId(event.target.value)}
          className="rounded-lg border border-black/15 bg-white px-3 py-2 outline-none ring-primary/40 focus:ring"
        >
          <option value="">Selecione um cliente</option>
          {clientes.map((cliente) => (
            <option key={cliente.id} value={cliente.id}>
              {cliente.nome}
            </option>
          ))}
        </select>
      </label>

      <label className="flex max-w-xs flex-col gap-1 text-sm">
        Data de Entrega
        <input
          type="date"
          name="data_entrega_prevista"
          defaultValue={pedidoEdicao?.data_entrega_prevista ?? ""}
          className="rounded-lg border border-black/15 bg-white px-3 py-2 outline-none ring-primary/40 focus:ring"
        />
      </label>

      <div className="space-y-3">
        <p className="text-sm font-medium">Itens do pedido</p>

        {itens.map((item, index) => {
          const produto = produtosPorId.get(item.produto_id);
          const falta = faltas.get(item.produto_id);
          const produtosFiltrados = produtos.filter(
            (produtoItem) => obterSaborProduto(produtoItem) === item.sabor,
          );
          return (
            <div
              key={`${index}-${item.produto_id}`}
              className="grid gap-2 rounded-lg border border-black/10 p-3 md:grid-cols-[120px_minmax(140px,1fr)_180px_56px]"
            >
              <label className="flex flex-col gap-1 text-sm">
                Sabor
                <select
                  value={item.sabor}
                  onChange={(event) =>
                    atualizarItem(index, {
                      ...item,
                      sabor: event.target.value as ItemForm["sabor"],
                      produto_id: "",
                      valor_antigo: null,
                    })
                  }
                  className="rounded-lg border border-black/15 bg-white px-3 py-2 outline-none ring-primary/40 focus:ring"
                >
                  <option value="">Selecione</option>
                  <option value="frango">Frango</option>
                  <option value="carne">Carne</option>
                  <option value="palmito">Palmito</option>
                  <option value="calabresa">Calabresa</option>
                  <option value="camarao">Camarao</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-sm">
                Produto
                <select
                  value={item.produto_id}
                  onChange={(event) => {
                    const produtoSelecionado = produtosPorId.get(event.target.value);
                    atualizarItem(index, {
                      ...item,
                      produto_id: event.target.value,
                      sabor: produtoSelecionado ? obterSaborProduto(produtoSelecionado) : item.sabor,
                      // Cada travessa tem o proprio peso: um item por travessa.
                      quantidade: produtoSelecionado?.preco_variavel ? 1 : item.quantidade,
                      valor_antigo: null,
                    });
                  }}
                  className="rounded-lg border border-black/15 bg-white px-3 py-2 outline-none ring-primary/40 focus:ring"
                >
                  <option value="">{item.sabor ? "Selecione" : "Escolha o sabor primeiro"}</option>
                  {produtosFiltrados.map((produtoItem) => (
                    <option key={produtoItem.id} value={produtoItem.id}>
                      {produtoItem.nome}{" "}
                      {produtoItem.preco_variavel
                        ? "(sob encomenda)"
                        : `(estoque: ${produtoItem.estoque_atual})`}
                    </option>
                  ))}
                </select>
              </label>

              {produto?.preco_variavel ? (
                <p className="self-end py-2 text-sm text-foreground/70">
                  {item.quantidade} travessa{item.quantidade > 1 ? "s" : ""}
                </p>
              ) : (
              <label className="flex flex-col gap-1 text-sm">
                Quantidade
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={item.quantidade}
                    onChange={(event) =>
                      atualizarItem(index, {
                        ...item,
                        quantidade: Math.max(1, Number(event.target.value || 1)),
                      })
                    }
                    className="w-16 rounded-lg border border-black/15 bg-white px-2 py-2 text-center outline-none ring-primary/40 focus:ring"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      atualizarItem(index, {
                        ...item,
                        quantidade: Math.max(1, item.quantidade - 1),
                      })
                    }
                    className="min-w-10 rounded-md border border-black/20 px-3 py-2 text-sm"
                    aria-label="Diminuir quantidade"
                    title="Diminuir quantidade"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      atualizarItem(index, {
                        ...item,
                        quantidade: item.quantidade + 1,
                      })
                    }
                    className="min-w-10 rounded-md border border-black/20 px-3 py-2 text-sm"
                    aria-label="Aumentar quantidade"
                    title="Aumentar quantidade"
                  >
                    +
                  </button>
                </div>
              </label>
              )}

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => removerItem(index)}
                  className="w-full rounded-lg border border-black/20 p-2 text-sm"
                  aria-label="Remover item"
                  title="Remover item"
                >
                  <span className="flex items-center justify-center">
                    <TrashIcon />
                  </span>
                </button>
              </div>

              {produto?.preco_variavel ? (
                <CamposTravessa
                  item={item}
                  nomeProduto={produto.nome}
                  precoKg={precoKgTravessa(produto.nome, produtos)}
                  onChange={(pesos) => atualizarItem(index, { ...item, ...pesos })}
                />
              ) : produto ? (
                <p className="text-xs text-foreground/70 md:col-span-4">
                  Preco unitario:{" "}
                  {new Intl.NumberFormat("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  }).format(produto.preco)}
                </p>
              ) : null}

              {falta ? (
                <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900 md:col-span-4">
                  {descreverFalta(falta)}
                </p>
              ) : null}
            </div>
          );
        })}

        <button
          type="button"
          onClick={adicionarItem}
          className="rounded-lg border border-black/20 px-3 py-2 text-sm"
        >
          + Adicionar item
        </button>
      </div>

      <input type="hidden" name="itens" value={JSON.stringify(itensValidos)} />

      <p className="text-sm">
        Valor total:{" "}
        <span className="font-semibold text-primary">
          {new Intl.NumberFormat("pt-BR", {
            style: "currency",
            currency: "BRL",
          }).format(totalEstimado)}
        </span>
      </p>

      {faltas.size > 0 ? (
        <p className="w-fit rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900">
          Ha itens sem estoque suficiente. O pedido pode ser salvo mesmo assim (encomenda).
        </p>
      ) : null}

      {state.message ? (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            state.ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700"
          }`}
        >
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={isPending || clientes.length === 0 || produtos.length === 0}
        className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-contrast disabled:cursor-not-allowed disabled:opacity-70"
      >
        {isPending ? "Salvando..." : emEdicao ? "Salvar" : "Criar pedido"}
      </button>

      {emEdicao || mostrarCancelarNovo ? (
        <Link
          href={urlPedidos(statusFiltro, mesFiltro)}
          className="ml-2 inline-block rounded-lg border border-black/20 px-4 py-2 text-sm font-medium"
        >
          Cancelar
        </Link>
      ) : null}
    </form>
  );
}
