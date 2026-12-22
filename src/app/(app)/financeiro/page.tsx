import Link from "next/link";
import { EditIcon } from "@/components/action-icons";
import { requireSession } from "@/lib/auth";
import { formatarDataCurta } from "@/lib/datas";
import { diaEmBrasilia, rotuloMes, type Lancamento, type MesFinanceiro, type TipoLancamento } from "@/lib/financeiro";
import { carregarFinanceiro } from "@/lib/financeiro-servidor";
import { rotuloFormaPagamento } from "@/lib/forma-pagamento";
import { hasSupabaseEnv } from "@/lib/supabase";
import { ConfigForm } from "./config-form";
import { ExcluirLancamentoButton } from "./excluir-lancamento-button";
import { LancamentoForm } from "./lancamento-form";

const AVISO = "rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900";

function formatarMoeda(valor: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor);
}

function Total({ titulo, valor, detalhe }: { titulo: string; valor: number; detalhe?: string }) {
  return (
    <article className="rounded-xl border border-black/10 bg-surface p-4">
      <h2 className="text-sm text-foreground/70">{titulo}</h2>
      <p className={`mt-1 text-xl font-semibold ${valor < 0 ? "text-red-700" : "text-primary"}`}>{formatarMoeda(valor)}</p>
      {detalhe ? <p className="mt-1 text-xs text-foreground/70">{detalhe}</p> : null}
    </article>
  );
}

function Lista({
  titulo,
  tipo,
  itens,
  mes,
}: {
  titulo: string;
  tipo: TipoLancamento;
  itens: Lancamento[];
  mes: string;
}) {
  const nome = tipo === "despesa" ? "despesa" : "retirada";
  return (
    <article className="rounded-xl border border-black/10 bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-medium">{titulo}</h2>
        <Link
          href={`/financeiro?mes=${mes}&novo=${tipo}`}
          className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-contrast"
        >
          Nova {nome}
        </Link>
      </div>
      {itens.length === 0 ? (
        <p className="mt-3 text-sm text-foreground/70">Nenhuma {nome} neste mês.</p>
      ) : (
        <ul className="mt-3 divide-y divide-black/5">
          {itens.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="break-words font-medium">{item.descricao}</p>
                <p className="text-xs text-foreground/70">
                  {[
                    formatarDataCurta(item.data),
                    rotuloFormaPagamento(item.forma_pagamento),
                    item.quantidade !== 1
                      ? `${item.quantidade.toLocaleString("pt-BR")} x ${formatarMoeda(item.valor_unitario)}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-semibold">{formatarMoeda(item.valor_total)}</span>
                <Link
                  href={`/financeiro?mes=${mes}&editar=${item.id}`}
                  className="rounded-md border border-black/20 p-2 text-xs"
                  aria-label={`Editar ${item.descricao}`}
                  title="Editar"
                >
                  <EditIcon />
                </Link>
                <ExcluirLancamentoButton id={item.id} descricao={item.descricao} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

async function carregar(tenantId: string) {
  if (!hasSupabaseEnv()) return { dados: null, erro: "Configure o Supabase para usar o financeiro." };
  try {
    return { dados: await carregarFinanceiro(tenantId), erro: "" };
  } catch (erro) {
    return { dados: null, erro: erro instanceof Error ? erro.message : "erro desconhecido" };
  }
}

type PageProps = {
  searchParams: Promise<{ mes?: string; novo?: string; editar?: string }>;
};

export default async function FinanceiroPage({ searchParams }: PageProps) {
  const sessao = await requireSession();
  const params = await searchParams;
  const { dados, erro } = await carregar(sessao.tenantId);

  if (!dados) {
    return (
      <section className="space-y-6">
        <h1 className="text-2xl font-semibold">Financeiro</h1>
        <article className={AVISO}>Não foi possível carregar o financeiro: {erro}</article>
      </section>
    );
  }

  const { meses } = dados;
  const indice = [params.mes, dados.mesAtual]
    .map((mes) => meses.findIndex((item) => item.mes === mes))
    .find((posicao) => posicao >= 0);
  const mes: MesFinanceiro = meses[indice ?? 0];
  const [anterior, proximo] = [meses[(indice ?? 0) - 1], meses[(indice ?? 0) + 1]];

  const edicao = [...mes.despesas, ...mes.retiradas].find((item) => item.id === params.editar) ?? null;
  const tipoNovo = params.novo === "despesa" || params.novo === "retirada" ? params.novo : null;
  const tipoFormulario = edicao?.tipo ?? tipoNovo;
  const hoje = diaEmBrasilia(new Date().toISOString());

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-foreground/70">Controle mensal</p>
          <h1 className="text-2xl font-semibold">Financeiro</h1>
        </div>
        {/* <a> e nao <Link>: e um download, nao pode ser pre-carregado. */}
        <a
          href="/financeiro/planilha"
          download
          className="inline-block rounded-lg bg-primary px-4 py-2 text-center text-sm font-medium text-primary-contrast"
        >
          Baixar planilha
        </a>
      </header>

      {!dados.configurado ? (
        <article className={AVISO}>
          Informe o mês inicial e o saldo inicial no fim desta página para o lucro sair certo.
        </article>
      ) : null}

      <nav className="flex items-center justify-between gap-2" aria-label="Mês">
        {anterior ? (
          <Link href={`/financeiro?mes=${anterior.mes}`} className="rounded-lg border border-black/20 px-3 py-2 text-sm">
            ← {rotuloMes(anterior.mes)}
          </Link>
        ) : (
          <span />
        )}
        <p className="text-lg font-semibold">{rotuloMes(mes.mes)}</p>
        {proximo ? (
          <Link href={`/financeiro?mes=${proximo.mes}`} className="rounded-lg border border-black/20 px-3 py-2 text-sm">
            {rotuloMes(proximo.mes)} →
          </Link>
        ) : (
          <span />
        )}
      </nav>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Total
          titulo="Vendas"
          valor={mes.totalVendas}
          detalhe={mes.aReceber > 0 ? `${formatarMoeda(mes.aReceber)} ainda não pagos` : undefined}
        />
        <Total titulo="Despesas" valor={mes.totalDespesas} />
        <Total titulo="Retiradas" valor={mes.totalRetiradas} />
        <Total titulo="Saldo anterior" valor={mes.saldoAnterior} />
        <Total titulo="Lucro bruto" valor={mes.lucroBruto} detalhe="Saldo anterior + vendas - despesas" />
        <Total titulo="Lucro líquido" valor={mes.lucroLiquido} detalhe="Lucro bruto - retiradas" />
      </div>

      {tipoFormulario ? (
        <LancamentoForm
          key={edicao?.id ?? tipoFormulario}
          tipo={tipoFormulario}
          edicao={edicao}
          mes={mes.mes}
          dataPadrao={hoje.startsWith(mes.mes) ? hoje : `${mes.mes}-01`}
        />
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Lista titulo="Despesas" tipo="despesa" itens={mes.despesas} mes={mes.mes} />
        <Lista titulo="Retiradas" tipo="retirada" itens={mes.retiradas} mes={mes.mes} />
      </div>

      <details className="rounded-xl border border-black/10 bg-surface p-4" open={!dados.configurado}>
        <summary className="cursor-pointer text-lg font-medium">Saldo inicial</summary>
        <ConfigForm mesInicial={dados.mesInicial} saldoInicial={dados.saldoInicial} />
      </details>
    </section>
  );
}
