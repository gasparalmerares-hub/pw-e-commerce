"use client";

import { useState } from "react";
import { FaChevronDown, FaFileInvoice } from "react-icons/fa";
import { dolares, pesos, usdFletePorCamiseta } from "@/lib/encargoCostos";
import { nombreImportacion, dolaresImportacion, MAX_OBSERVACION } from "@/lib/importaciones";

const fechaCorta = (iso) => (iso ? new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "");

// Pestaña "Importaciones": qué camisetas vienen en cada una y de quién son,
// cuántos dólares separar y las observaciones (ver lib/importaciones.js).
// onFactura abre la ventana de la factura para BIO Trade (en page.js).
// plata: dólar de hoy y costos por camiseta (/api/admin/encargos/plata).
export default function Importaciones({ importaciones, onGuardado, onFactura, plata, onCostos }) {
  if (!importaciones) return <p className="text-center text-gray-500 py-20">No se pudieron cargar las importaciones. Actualizá la página.</p>;
  return (
    <div className="flex flex-col gap-4">
      <DolarYCostos plata={plata} onGuardado={onCostos} />
      {!importaciones.length && (
        <p className="text-center text-gray-500 py-20">
          Todavía no hay importaciones guardadas. Se crean solas al marcar camisetas como encargadas.
        </p>
      )}
      {importaciones.map((imp, i) => (
        <Importacion key={imp.numero} imp={imp} abierta={i === 0} onGuardado={onGuardado} onFactura={onFactura} dolar={plata?.dolar?.naranjax} />
      ))}
    </div>
  );
}

function Importacion({ imp, abierta, onGuardado, onFactura, dolar }) {
  const [ver, setVer] = useState(abierta);
  const usd = dolaresImportacion(imp);

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-4">
      <h2 className="font-bold text-gray-900">{nombreImportacion(imp.numero)}</h2>
      <p className="text-xs text-gray-500">
        Encargada el {fechaCorta(imp.creada)} · {usd.unidades} camiseta{usd.unidades !== 1 ? "s" : ""} × {dolares(usd.porUnidad)}
      </p>

      <div className="mt-3 flex flex-col gap-1.5 text-sm">
        <Monto texto="Para pagarle al proveedor (1688)" usd={usd.proveedor} dolar={dolar} />
        <Monto texto="Para el flete (se paga cuando llega)" usd={usd.flete} dolar={dolar} />
        <Monto texto="Total a separar" usd={usd.total} dolar={dolar} total />
      </div>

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

// Un monto en dólares y cuánto sale comprarlo hoy en Naranja X
function Monto({ texto, usd, dolar, total = false }) {
  return (
    <div className={`flex justify-between gap-3 ${total ? "border-t border-gray-200 pt-1.5" : ""}`}>
      <span className={total ? "font-semibold text-gray-900" : "text-gray-600"}>{texto}</span>
      <span className="text-right">
        <strong className={total ? "text-orange-600 text-base" : "text-gray-900"}>{dolares(usd)}</strong>
        {dolar && <span className="text-gray-500"> · {pesos(usd * dolar)}</span>}
      </span>
    </div>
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

// Dólar de Naranja X de hoy (para los montos en pesos) y costos por camiseta.
// Cambiar los costos vale para las próximas importaciones: las guardadas
// conservan los del día en que se encargaron.
function DolarYCostos({ plata, onGuardado }) {
  const [editando,  setEditando]  = useState(null); // "dolar" | "costos"
  const [precioNX,  setPrecioNX]  = useState("");
  const [costos,    setCostos]    = useState(null);
  const [guardando, setGuardando] = useState(false);

  if (!plata?.costos) return null;
  const c = plata.costos;
  const nx = plata.dolar?.naranjax ?? null;
  const diferencia = ((plata.calibracion.precio / plata.calibracion.mayorista - 1) * 100)
    .toLocaleString("es-AR", { maximumFractionDigits: 1 });

  async function guardar(clave, valor) {
    setGuardando(true);
    try {
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [clave]: JSON.stringify(valor) }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "No se pudo guardar");
      setEditando(null);
      await onGuardado();
    } catch (err) {
      alert(err.message);
    } finally {
      setGuardando(false);
    }
  }

  const inputClass = "w-24 bg-gray-50 border border-gray-300 rounded-lg px-2 py-1 text-gray-900 text-sm focus:outline-none focus:border-orange-500";

  return (
    <section className="bg-white border border-gray-200 rounded-xl p-4">
      {/* Dólar Naranja X */}
      <div className="text-xs text-gray-500">
        {plata.dolar ? (
          <>
            Dólar Naranja X hoy: <strong className="text-gray-800">{pesos(nx)}</strong>
            {" "}(estimado con el oficial mayorista, {pesos(plata.dolar.mayorista)}, + {diferencia}%)
            {editando !== "dolar" && (
              <button onClick={() => { setPrecioNX(String(nx)); setEditando("dolar"); }} className="ml-2 underline text-gray-600 hover:text-gray-900">
                Corregir
              </button>
            )}
          </>
        ) : (
          <>No se pudo traer la cotización ahora. Los dólares a separar están bien igual; solo falta el precio en pesos.</>
        )}
      </div>
      {editando === "dolar" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-600">Precio de la app de Naranja X hoy: $</span>
          <input type="number" value={precioNX} onChange={(e) => setPrecioNX(e.target.value)} className={inputClass} />
          <button
            onClick={() => guardar("dolar_naranjax", { precio: Number(precioNX), mayorista: plata.dolar.mayorista, fecha: new Date().toISOString().slice(0, 10) })}
            disabled={guardando || !(Number(precioNX) > 0)}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-orange-500 text-black hover:bg-orange-400 disabled:opacity-50"
          >
            {guardando ? "Guardando..." : "Guardar"}
          </button>
          <button onClick={() => setEditando(null)} className="text-xs text-gray-500 underline">Cancelar</button>
        </div>
      )}

      {/* Costos por camiseta */}
      <div className="mt-1 text-xs text-gray-500">
        Costo por camiseta para las próximas importaciones: {dolares(c.usdCamiseta)} en 1688 (con comisión) · {String(c.kgCamiseta).replace(".", ",")} kg × {dolares(c.usdKgFlete)} el kg = {dolares(usdFletePorCamiseta(c))} de flete
        {editando !== "costos" && (
          <button onClick={() => { setCostos({ ...c }); setEditando("costos"); }} className="ml-2 underline text-gray-600 hover:text-gray-900">
            Cambiar
          </button>
        )}
      </div>
      {editando === "costos" && costos && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600">
          <label className="flex items-center gap-2">USD por camiseta en 1688
            <input type="number" step="0.01" value={costos.usdCamiseta} onChange={(e) => setCostos({ ...costos, usdCamiseta: e.target.value })} className={inputClass} />
          </label>
          <label className="flex items-center gap-2">Kg por camiseta
            <input type="number" step="0.01" value={costos.kgCamiseta} onChange={(e) => setCostos({ ...costos, kgCamiseta: e.target.value })} className={inputClass} />
          </label>
          <label className="flex items-center gap-2">USD del flete por kg
            <input type="number" step="0.01" value={costos.usdKgFlete} onChange={(e) => setCostos({ ...costos, usdKgFlete: e.target.value })} className={inputClass} />
          </label>
          <button
            onClick={() => guardar("costos_encargo", { usdCamiseta: Number(costos.usdCamiseta), kgCamiseta: Number(costos.kgCamiseta), usdKgFlete: Number(costos.usdKgFlete) })}
            disabled={guardando}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-orange-500 text-black hover:bg-orange-400 disabled:opacity-50"
          >
            {guardando ? "Guardando..." : "Guardar"}
          </button>
          <button onClick={() => setEditando(null)} className="text-xs text-gray-500 underline">Cancelar</button>
        </div>
      )}
    </section>
  );
}
