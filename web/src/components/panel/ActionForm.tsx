"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/panel/ui";

type State = { ok: boolean; message: string } | null;

// Formulario de una acción del panel: confirma si hace falta, guarda y muestra el resultado.
// La confirmación sale dentro de la página (no con window.confirm): en iPhone, Safari a veces bloquea esa ventanita
// y la toma como "Cancelar" sin avisar, y el botón parecía no hacer nada (Diego, mandar el cast, 2026-12-15).
export function ActionForm({
  action,
  hidden,
  confirm,
  submit,
  submitClass = "rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala disabled:opacity-60",
  children,
  inline,
}: {
  action: (prev: State, f: FormData) => Promise<State>;
  hidden?: Record<string, string>;
  confirm?: string;
  submit: React.ReactNode;
  submitClass?: string;
  children?: React.ReactNode;
  inline?: boolean;
}) {
  const [state, run, pending] = useActionState<State, FormData>(action, null);
  const form = useRef<HTMLFormElement>(null);
  const [porConfirmar, setPorConfirmar] = useState<FormData | null>(null);
  // Lo escrito se conserva si algo sale mal (antes el formulario se vaciaba siempre); solo se limpia al guardar bien.
  useEffect(() => { if (state?.ok) form.current?.reset(); }, [state]);
  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        const datos = new FormData(e.currentTarget, submitter);
        if (confirm) { setPorConfirmar(datos); return; }
        startTransition(() => run(datos));
      }}
      className={inline ? "inline-flex max-w-full flex-wrap items-center gap-2" : "flex flex-col gap-3"}
    >
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      {porConfirmar ? (
        <div role="alertdialog" aria-label="Confirmar" className="flex w-full flex-col gap-3 rounded-xl border border-aviso/50 bg-aviso/10 p-3 text-sm">
          <p className="font-semibold text-texto">{confirm}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus onClick={() => { const datos = porConfirmar; setPorConfirmar(null); startTransition(() => run(datos)); }}
              className="rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala">Sí, continuar</button>
            <button type="button" onClick={() => setPorConfirmar(null)} className="rounded-full border border-linea-2 px-4 py-2 text-sm font-bold hover:border-white/50">Cancelar</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={pending} className={submitClass}>{pending ? "Un momento…" : submit}</button>
          {state && <Notice ok={state.ok}>{state.message}</Notice>}
        </div>
      )}
    </form>
  );
}
