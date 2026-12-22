"use client";

import { TrashIcon } from "@/components/action-icons";
import { excluirLancamento } from "./actions";

export function ExcluirLancamentoButton({ id, descricao }: { id: string; descricao: string }) {
  return (
    <form
      action={excluirLancamento}
      onSubmit={(event) => {
        if (!window.confirm(`Tem certeza que deseja excluir "${descricao}"?`)) event.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        className="rounded-md border border-red-300 bg-red-50 p-2 text-xs text-red-700"
        aria-label={`Excluir ${descricao}`}
        title="Excluir"
      >
        <TrashIcon />
      </button>
    </form>
  );
}
