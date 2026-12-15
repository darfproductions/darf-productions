import Link from "next/link";

// DARF Academy (0187): barra de "vista previa" mientras no está abierta y el cambio entre las dos marcas de DARF.
export function AcademyBarra({ publica, aqui }: { publica: boolean; aqui?: { href: string; label: string } }) {
  return (
    <>
      {!publica && (
        <p className="bg-[#0B0910] px-4 py-2 text-center text-xs font-bold text-white">
          Vista previa solo para Casa DARF · el público todavía no ve DARF Academy
        </p>
      )}
      <nav aria-label="Marcas de DARF" className="border-b border-black/10 bg-[#F4F1F8] text-[#0B0910]">
        <div className="mx-auto flex max-w-[1200px] items-center gap-4 px-5 py-2 text-xs font-bold uppercase tracking-[0.15em]">
          <Link href="/" className="opacity-60 hover:opacity-100">DARF Productions</Link>
          <span className="opacity-30">|</span>
          {aqui ? <Link href="/academy" className="opacity-60 hover:opacity-100">DARF Academy</Link> : <span aria-current="page">DARF Academy</span>}
          {aqui && <><span className="opacity-30">/</span><span aria-current="page" className="truncate">{aqui.label}</span></>}
        </div>
      </nav>
    </>
  );
}
