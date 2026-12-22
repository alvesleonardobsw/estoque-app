"use client";

import { useActionState } from "react";
import Link from "next/link";
import type { Lancamento, TipoLancamento } from "@/lib/financeiro";
import { FORMAS_PAGAMENTO } from "@/lib/forma-pagamento";
import { salvarLancamento } from "./actions";

const CAMPO = "rounded-lg border border-black/15 bg-white px-3 py-2 outline-none ring-primary/40 focus:ring";

function numeroParaCampo(valor: number, casas = 0) {
  return valor.toLocaleString("pt-BR", { useGrouping: false, minimumFractionDigits: casas, maximumFractionDigits: 3 });
}

export function LancamentoForm({
  tipo,
  edicao,
  mes,
  dataPadrao,
}: {
  tipo: TipoLancamento;
  edicao: Lancamento | null;
  mes: string;
  dataPadrao: string;
}) {
  const [state, formAction, isPending] = useActionState(salvarLancamento, { ok: false, message: "" });
  const despesa = tipo === "despesa";
  const nome = despesa ? "despesa" : "retirada";

  return (
    <form action={formAction} className="space-y-4 rounded-xl border border-black/10 bg-surface p-4">
      <h2 className="text-lg font-medium">{edicao ? `Editar ${nome}` : `Nova ${nome}`}</h2>
      <input type="hidden" name="id" value={edicao?.id ?? ""} />
      <input type="hidden" name="tipo" value={tipo} />

      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          {despesa ? "Produto" : "Motivo"}
          <input
            name="descricao"
            required
            defaultValue={edicao?.descricao ?? ""}
            placeholder={despesa ? "Ex.: Manteiga" : "Ex.: Gasolina"}
            className={CAMPO}
          />
        </label>

        <label className="flex flex-col gap-1 text-sm">
          Data
          <input name="data" type="date" required defaultValue={edicao?.data ?? dataPadrao} className={CAMPO} />
        </label>

        <label className="flex flex-col gap-1 text-sm">
          Pagamento
          <select name="forma_pagamento" defaultValue={edicao?.forma_pagamento ?? ""} className={CAMPO}>
            <option value="">Não informado</option>
            {Object.entries(FORMAS_PAGAMENTO).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </label>

        {despesa ? (
          <label className="flex flex-col gap-1 text-sm">
            Quantidade
            <input
              name="quantidade"
              required
              inputMode="decimal"
              defaultValue={edicao ? numeroParaCampo(edicao.quantidade) : "1"}
              className={CAMPO}
            />
          </label>
        ) : null}

        <label className="flex flex-col gap-1 text-sm">
          {despesa ? "Valor unitário (R$)" : "Valor (R$)"}
          <input
            name="valor"
            required
            inputMode="decimal"
            defaultValue={edicao ? numeroParaCampo(edicao.valor_unitario, 2) : ""}
            placeholder="0,00"
            className={CAMPO}
          />
        </label>
      </div>

      {state.message ? (
        <p
          className={`rounded-lg px-3 py-2 text-sm ${
            state.ok ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700"
          }`}
        >
          {state.message}
        </p>
      ) : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-contrast disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isPending ? "Salvando..." : `Salvar ${nome}`}
        </button>
        <Link href={`/financeiro?mes=${mes}`} className="rounded-lg border border-black/20 px-4 py-2 text-sm font-medium">
          Fechar
        </Link>
      </div>
    </form>
  );
}
