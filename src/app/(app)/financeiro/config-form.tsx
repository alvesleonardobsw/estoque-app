"use client";

import { useActionState } from "react";
import { salvarConfig } from "./actions";

const CAMPO = "rounded-lg border border-black/15 bg-white px-3 py-2 outline-none ring-primary/40 focus:ring";

export function ConfigForm({ mesInicial, saldoInicial }: { mesInicial: string; saldoInicial: number }) {
  const [state, formAction, isPending] = useActionState(salvarConfig, { ok: false, message: "" });

  return (
    <form action={formAction} className="mt-3 space-y-3">
      <p className="text-sm text-foreground/70">
        O controle começa neste mês, com o saldo que sobrou do mês anterior. O que for de antes dele não entra na conta.
      </p>
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
        <label className="flex flex-col gap-1 text-sm">
          Mês inicial
          <input name="mes_inicial" type="month" required defaultValue={mesInicial} placeholder="2026-12" className={CAMPO} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Saldo inicial (R$)
          <input
            name="saldo_inicial"
            required
            defaultValue={saldoInicial.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
            className={CAMPO}
          />
        </label>
        <button
          type="submit"
          disabled={isPending}
          className="self-end rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-contrast disabled:opacity-70"
        >
          {isPending ? "Salvando..." : "Salvar saldo"}
        </button>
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
    </form>
  );
}
