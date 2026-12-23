"use client";

import { useState } from "react";
import { FaChevronDown, FaFileInvoice } from "react-icons/fa";
import { dolares } from "@/lib/encargoCostos";
import { nombreImportacion, dolaresImportacion, MAX_OBSERVACION } from "@/lib/importaciones";

const fechaCorta = (iso) => (iso ? new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "");

// Pestaña "Importaciones": qué camisetas vienen en cada una y de quién son,
// cuántos dólares separar y las observaciones (ver lib/importaciones.js).
// onFactura abre la ventana de la factura para BIO Trade (en page.js).
export default function Importaciones({ importaciones, onGuardado, onFactura }) {
  if (!importaciones) return <p className="text-center text-gray-500 py-20">No se pudieron cargar las importaciones. Actualizá la página.</p>;
  if (!importaciones.length) {
    return (
      <p className="text-center text-gray-500 py-20">
        Todavía no hay importaciones guardadas. Se crean solas al marcar camisetas como encargadas.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {importaciones.map((imp, i) => (
        <Importacion key={imp.numero} imp={imp} abierta={i === 0} onGuardado={onGuardado} onFactura={onFactura} />
      ))}
    </div>
  );
}

function Importacion({ imp, abierta, onGuardado, onFactura }) {
  const [ver, setVer] = useState(abierta);
  const usd = dolaresImportacion(imp);

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-bold text-gray-900">{nombreImportacion(imp.numero)}</h2>
        <p className="text-sm text-gray-600">Separar <strong className="text-orange-600 text-base">{dolares(usd.total)}</strong></p>
      </div>
      <p className="text-xs text-gray-500">
        Encargada el {fechaCorta(imp.creada)} · {usd.unidades} camiseta{usd.unidades !== 1 ? "s" : ""} × {dolares(usd.porUnidad)}
      </p>
      <p className="text-xs text-gray-500">
        {dolares(usd.proveedor)} para 1688 + {dolares(usd.flete)} de flete (se paga cuando llega)
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button onClick={() => setVer(!ver)} className="flex items-center gap-2 text-sm font-semibold text-gray-700 hover:text-gray-900">
          <FaChevronDown className={`text-xs transition-transform ${ver ? "rotate-180" : ""}`} />
          {ver ? "Ocultar camisetas" : "Ver camisetas"}
        </button>
        {usd.unidades > 0 && (
          <button
            onClick={() => onFactura({ cantidad: usd.unidades, usdCamiseta: imp.costos.usdCamiseta, nombre: nombreImportacion(imp.numero) })}
            className="flex items-center gap-2 text-sm font-semibold px-3 py-2 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200"
          >
            <FaFileInvoice /> Factura para BIO Trade
          </button>
        )}
      </div>
      {ver && (
        <ul className="mt-2 divide-y divide-gray-100 border-t border-gray-100">
          {imp.camisetas.map((c) => (
            <li key={`${c.pedidoId}:${c.index}`} className="flex items-center gap-3 py-2">
              <div className="shrink-0 w-10 h-10 rounded-lg bg-white overflow-hidden border border-gray-100">
                {c.imagen && <img src={c.imagen} alt="" className="w-full h-full object-contain" />}
              </div>
              <div className="flex-1 min-w-0 text-sm">
                <p className="font-semibold text-gray-900">{c.cliente || "—"}</p>
                <p className="text-gray-700">
                  {c.nombre} · Talle <strong>{c.talle}</strong>
                  {c.cantidad > 1 && <> · <strong>x{c.cantidad}</strong></>}
                </p>
                {c.parches.some(Boolean) && (
                  <p className="text-xs font-semibold text-orange-600">
                    {c.parches.map((p) => p?.toUpperCase() ?? "sin estampa").join(" / ")}
                  </p>
                )}
              </div>
              <span className="shrink-0 text-xs text-gray-500">{dolares(usd.porUnidad * c.cantidad)}</span>
            </li>
          ))}
        </ul>
      )}

      <Observacion imp={imp} onGuardado={onGuardado} />
    </section>
  );
}

function Observacion({ imp, onGuardado }) {
  const [texto, setTexto] = useState(imp.observacion);
  const [guardando, setGuardando] = useState(false);
  const cambio = texto.trim() !== imp.observacion;

  async function guardar() {
    setGuardando(true);
    try {
      const res = await fetch("/api/admin/encargos/importaciones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numero: imp.numero, observacion: texto }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Error al guardar");
      await onGuardado();
    } catch (err) {
      alert(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="mt-3">
      <label className="flex flex-col gap-1 text-xs text-gray-500 font-medium">
        Observaciones
        <textarea
          value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} maxLength={MAX_OBSERVACION}
          placeholder="Cambios de esta importación: camisetas sin stock, reembolsos, etc."
          className="bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 font-normal focus:outline-none focus:border-orange-500"
        />
      </label>
      {cambio && (
        <button onClick={guardar} disabled={guardando} className="mt-2 text-xs font-semibold px-3 py-1.5 rounded-lg bg-orange-500 text-black hover:bg-orange-400 disabled:opacity-50">
          {guardando ? "Guardando..." : "Guardar observación"}
        </button>
      )}
    </div>
  );
}
