"use client";

import { useState, useEffect } from "react";
import { FaSpinner, FaWhatsapp, FaDownload, FaTimes, FaCheck, FaImages, FaFileInvoice, FaCopy } from "react-icons/fa";
import { facturaPdf } from "@/lib/facturaPdf";
import { personalizacionesDe } from "@/lib/personalizacion";
import { armarImagenCamiseta } from "@/lib/imagenCamiseta";
import { CARGA_ENCARGO, camisetasEnCarga, esPedidoMayorista } from "@/lib/mayorista";
import { usdFletePorCamiseta, dolares } from "@/lib/encargoCostos";
import { nombreImportacion, siguienteNumero } from "@/lib/importaciones";
import Importaciones from "./Importaciones";

// Camisetas por encargo de los pedidos pagados, agrupadas según qué pasó con
// el proveedor. El estado vive en cada item del pedido (ver /api/admin/encargos).
const PESTANAS = [
  { id: "por_encargar", label: "Por encargar" },
  { id: "encargado",    label: "Encargadas"   },
  { id: "llego",        label: "Llegaron"     },
  { id: "importaciones", label: "Importaciones" }, // cada tanda encargada, guardada con su nombre
];

function formatearFecha(iso) {
  return iso ? new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" }) : "";
}

const pesos = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-AR");
const unidades = (fila) => Number(fila.item.cantidad) || 1;

// Una fila por camiseta por encargo (catálogo y niños) de los pedidos pagados.
// Los pedidos ya enviados o entregados no aparecen: ya se despacharon.
function armarFilas(pedidos) {
  const filas = [];
  for (const p of pedidos) {
    if (p.estado !== "pagado" || esPedidoMayorista(p)) continue; // la lista es solo minorista
    (p.items ?? []).forEach((item, index) => {
      if (item.tabla !== "productos_catalogo") return;
      filas.push({
        key:     `${p.id}:${index}`,
        pedidoId: p.id,
        index,
        item,
        cliente: p.nombre,
        fecha:   p.created_at,
        estado:  item.encargo?.estado ?? "por_encargar",
        perss:   personalizacionesDe(p, item), // una por unidad (null = sin parche)
      });
    });
  }
  // Los pedidos más viejos primero: son los que hay que encargar antes
  return filas.sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
}

// ─── Imagen para el proveedor: foto + talle, nombre y número en grande ──────

// Una imagen por camiseta (unidad), con su propia personalización
function armarImagen(fila, pers, n) {
  // Mismo formato que se le manda al proveedor: talle, nombre y #número
  const lineas = [String(fila.item.talle)];
  if (pers?.nombre) lineas.push(pers.nombre.toUpperCase());
  if (pers?.numero) lineas.push(`#${pers.numero}`);
  if (pers && !pers.nombre && !pers.numero) lineas.push(pers.texto.toUpperCase());
  return armarImagenCamiseta({
    imagen: fila.item.imagen,
    lineas,
    nombreArchivo: `encargo-${String(n).padStart(2, "0")}.jpg`,
  });
}

// ─── Página ──────────────────────────────────────────────────────────────────

export default function EncargosPage() {
  const [filas,      setFilas]      = useState([]);
  const [cargando,   setCargando]   = useState(true);
  const [error,      setError]      = useState(null);
  const [pestana,    setPestana]    = useState("por_encargar");
  const [seleccion,  setSeleccion]  = useState(new Set());
  const [guardando,  setGuardando]  = useState(false);
  const [preparando, setPreparando] = useState(false);
  const [imagenes,   setImagenes]   = useState(null); // [{ file, url }]
  const [cargaAuto,  setCargaAuto]  = useState(0);    // camisetas mayoristas a medida esperando carga
  const [ajuste,     setAjuste]     = useState("0"); // ajuste manual (camisetas propias, correcciones)
  const [ajusteDB,   setAjusteDB]   = useState("0");
  const [guardandoAjuste, setGuardandoAjuste] = useState(false);
  const [pedidosCarga, setPedidosCarga] = useState([]); // pedidos a medida mayoristas en la carga actual
  // Cuánto pagó cada cliente, cuánto se deposita y cuándo, más el dólar de
  // Naranja X y los costos por camiseta (ver /api/admin/encargos/plata)
  const [plata,      setPlata]      = useState(null);
  // Ventana con la factura y los datos para la pre-alerta de BIO Trade
  const [facturaDe,  setFacturaDe]  = useState(null); // { cantidad, usdCamiseta, nombre? }
  const [importaciones, setImportaciones] = useState(null); // null = sin cargar (ver lib/importaciones.js)

  async function cargarPlata() {
    try {
      const res = await fetch(`/api/admin/encargos/plata?t=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setPlata(data);
    } catch {}
  }

  async function cargarImportaciones() {
    try {
      const res = await fetch(`/api/admin/encargos/importaciones?t=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setImportaciones(data);
    } catch {}
  }

  async function cargar() {
    cargarPlata();
    const listaImportaciones = cargarImportaciones();
    try {
      const res = await fetch(`/api/admin/pedidos?t=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error(data.error ?? "Error al cargar los pedidos");
      setFilas(armarFilas(data));
      setCargaAuto(camisetasEnCarga(data));
      setPedidosCarga(data.filter((p) => p.estado === "pagado" && (p.observaciones ?? "").includes("[ENCARGO]")));
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      await listaImportaciones;
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
    fetch(`/api/admin/config?t=${Date.now()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { const v = String(parseInt(d.carga_ajuste) || 0); setAjuste(v); setAjusteDB(v); })
      .catch(() => {});
    // Solo al abrir la página
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function guardarAjuste() {
    setGuardandoAjuste(true);
    try {
      const valor = String(parseInt(ajuste) || 0);
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carga_ajuste: valor }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Error al guardar");
      setAjuste(valor);
      setAjusteDB(valor);
    } catch (err) {
      alert(err.message);
    } finally {
      setGuardandoAjuste(false);
    }
  }

  const cargaTotal = Math.max(0, cargaAuto + (parseInt(ajuste) || 0));

  // Al despachar la carga a fábrica: sus camisetas mayoristas quedan marcadas
  // como encargadas (salen del conteo) y el ajuste manual vuelve a 0.
  async function vaciarCarga() {
    if (!confirm(`¿Vaciar la carga? Usalo cuando la despaches a fábrica: el contador vuelve a 0.`)) return;
    setGuardandoAjuste(true);
    try {
      const cambios = pedidosCarga.flatMap((p) => (p.items ?? [])
        .map((it, index) => ({ it, index }))
        .filter(({ it }) => it.tabla === "productos_catalogo" && !it.encargo)
        .map(({ it, index }) => ({ pedidoId: p.id, index, id: it.id, talle: it.talle, estado: "encargado" })));
      if (cambios.length) {
        const res = await fetch("/api/admin/encargos", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cambios }),
        });
        if (!res.ok) throw new Error((await res.json()).error ?? "Error al vaciar la carga");
      }
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carga_ajuste: "0" }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Error al guardar el ajuste");
      setAjuste("0");
      setAjusteDB("0");
      await cargar();
    } catch (err) {
      alert(err.message);
    } finally {
      setGuardandoAjuste(false);
    }
  }

  const visibles     = filas.filter((f) => f.estado === pestana);
  const elegidas     = visibles.filter((f) => seleccion.has(f.key));
  const todasElegidas = visibles.length > 0 && elegidas.length === visibles.length;

  // Camisetas por encargo de cada pedido (para aclarar cuando un pedido trae varias)
  const camisetasPorPedido = new Map();
  for (const f of filas) camisetasPorPedido.set(f.pedidoId, (camisetasPorPedido.get(f.pedidoId) ?? 0) + unidades(f));
  const usdPorCamiseta = plata?.costos ? plata.costos.usdCamiseta + usdFletePorCamiseta(plata.costos) : null;

  function cambiarPestana(id) {
    setPestana(id);
    setSeleccion(new Set());
  }

  function alternar(key) {
    setSeleccion((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function alternarTodas() {
    setSeleccion(todasElegidas ? new Set() : new Set(visibles.map((f) => f.key)));
  }

  // Las que pasan de "Por encargar" a encargadas quedan guardadas juntas como
  // la importación siguiente
  const nombreNueva = importaciones ? nombreImportacion(siguienteNumero(importaciones)) : null;

  async function moverA(estado) {
    if (elegidas.length === 0) return;
    const nuevaImportacion = pestana === "por_encargar" && estado === "encargado";
    setGuardando(true);
    try {
      const res = await fetch("/api/admin/encargos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nuevaImportacion,
          cambios: elegidas.map((f) => ({
            pedidoId: f.pedidoId, index: f.index, id: f.item.id, talle: f.item.talle, estado,
          })),
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? "Error al guardar");
      setSeleccion(new Set());
      cerrarImagenes();
      await cargar();
      if (nuevaImportacion) setPestana("importaciones");
    } catch (err) {
      alert(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function prepararImagenes() {
    if (elegidas.length === 0) return;
    setPreparando(true);
    try {
      // Una imagen por unidad: 2 camisetas iguales con nombres distintos son 2 fotos
      const lista = [];
      for (const fila of elegidas) {
        for (const pers of fila.perss) {
          const file = await armarImagen(fila, pers, lista.length + 1);
          lista.push({ file, url: URL.createObjectURL(file) });
        }
      }
      setImagenes(lista);
    } catch (err) {
      alert("No se pudieron armar las imágenes: " + err.message);
    } finally {
      setPreparando(false);
    }
  }

  function cerrarImagenes() {
    imagenes?.forEach((img) => URL.revokeObjectURL(img.url));
    setImagenes(null);
  }

  // Se llama desde un toque del usuario (las imágenes ya están armadas),
  // porque el celular solo abre el menú de compartir en respuesta a un toque.
  const files = imagenes?.map((img) => img.file) ?? [];
  const puedeCompartir = typeof navigator !== "undefined" && navigator.canShare?.({ files }) && files.length > 0;

  async function compartir() {
    try {
      await navigator.share({ files });
    } catch (err) {
      if (err?.name !== "AbortError") alert("No se pudo compartir. Probá con Descargar.");
    }
  }

  async function descargar() {
    for (const img of imagenes ?? []) {
      const a = document.createElement("a");
      a.href = img.url;
      a.download = img.file.name;
      a.click();
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-extrabold text-gray-900 mb-1">Encargos</h1>
      <p className="text-sm text-gray-500 mb-6">Camisetas por encargo de pedidos minoristas pagados.</p>

      {/* Carga a fábrica de los pedidos a medida mayoristas (se muestra en /mayorista) */}
      <section className="bg-white border border-gray-200 rounded-xl p-4 mb-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-bold text-gray-900">Carga mayorista a fábrica</h2>
          <p className="text-sm text-gray-700"><strong className="text-lg text-gray-900">{cargaTotal}</strong> / {CARGA_ENCARGO}</p>
        </div>
        <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden my-2">
          <div className={`h-full rounded-full ${cargaTotal >= CARGA_ENCARGO ? "bg-green-600" : "bg-orange-500"}`} style={{ width: `${Math.min(100, (cargaTotal / CARGA_ENCARGO) * 100)}%` }} />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600">
          <span>Pedidos a medida con seña: <strong>{cargaAuto}</strong></span>
          <label className="flex items-center gap-2">
            + Ajuste manual
            <input
              type="number" value={ajuste} onChange={(e) => setAjuste(e.target.value)}
              className="w-20 bg-gray-50 border border-gray-300 rounded-lg px-2 py-1 text-gray-900 text-center focus:outline-none focus:border-orange-500"
            />
          </label>
          {String(parseInt(ajuste) || 0) !== ajusteDB && (
            <button onClick={guardarAjuste} disabled={guardandoAjuste} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-orange-500 text-black hover:bg-orange-400 disabled:opacity-50">
              {guardandoAjuste ? "Guardando..." : "Guardar"}
            </button>
          )}
        </div>
        <p className="text-xs text-gray-400 mt-2">
          Sumá tus camisetas propias (o corregí el número) con el ajuste. Este contador lo ves solo vos: los clientes no lo ven.
          Cuando despachás la carga a fábrica, tocá “Vaciar carga” y el contador vuelve a 0.
        </p>
        {cargaTotal > 0 && (
          <button onClick={vaciarCarga} disabled={guardandoAjuste} className="mt-3 text-xs font-semibold px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-50">
            Vaciar carga (despachada)
          </button>
        )}
      </section>

      {/* Pestañas */}
      <div className="flex gap-2 mb-4 overflow-x-auto">
        {PESTANAS.map(({ id, label }) => {
          const n = id === "importaciones" ? importaciones?.length ?? 0 : filas.filter((f) => f.estado === id).length;
          return (
            <button
              key={id}
              onClick={() => cambiarPestana(id)}
              className={`shrink-0 text-sm font-semibold px-4 py-2 rounded-full transition-colors ${
                pestana === id ? "bg-orange-500 text-black" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {label} ({n})
            </button>
          );
        })}
      </div>

      {/* Dólares a comprar para las camisetas por encargar (aunque no haya,
          para ver el dólar del día y cambiar los costos) */}
      {pestana === "por_encargar" && !cargando && !error && (
        <DolaresEncargo
          filas={elegidas.length ? elegidas : visibles}
          seleccionadas={elegidas.length > 0}
          plata={plata}
          onGuardado={cargarPlata}
        />
      )}

      {cargando ? (
        <div className="flex items-center justify-center py-20">
          <FaSpinner className="text-orange-500 text-3xl animate-spin" />
        </div>
      ) : error ? (
        <p className="text-red-600 text-sm bg-red-50 border border-red-200 rounded-lg px-4 py-3">{error}</p>
      ) : pestana === "importaciones" ? (
        <Importaciones importaciones={importaciones} onGuardado={cargarImportaciones} onFactura={setFacturaDe} />
      ) : visibles.length === 0 ? (
        <p className="text-center text-gray-500 py-20">No hay camisetas en esta pestaña.</p>
      ) : (
        <>
          {/* Acciones */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <button onClick={alternarTodas} className="text-xs font-semibold px-3 py-2 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200">
              {todasElegidas ? "Quitar selección" : "Seleccionar todas"}
            </button>
            <span className="text-xs text-gray-500 mr-auto">{elegidas.length} seleccionada{elegidas.length !== 1 ? "s" : ""}</span>

            {(pestana === "por_encargar" || pestana === "encargado") && (
              <BotonAccion
                onClick={() => setFacturaDe({ cantidad: elegidas.reduce((n, f) => n + unidades(f), 0), usdCamiseta: plata?.costos?.usdCamiseta ?? 9.64 })}
                disabled={!elegidas.length}
                icon={FaFileInvoice}
                secundario
              >
                Factura para BIO Trade
              </BotonAccion>
            )}

            {pestana === "por_encargar" && (
              <>
                <BotonAccion onClick={prepararImagenes} disabled={!elegidas.length || preparando} icon={preparando ? FaSpinner : FaImages} spin={preparando}>
                  {preparando ? "Armando imágenes..." : "Preparar para el proveedor"}
                </BotonAccion>
                <BotonAccion onClick={() => moverA("encargado")} disabled={!elegidas.length || guardando} icon={FaCheck} secundario>
                  {nombreNueva ? `Encargadas: guardar como ${nombreNueva}` : "Marcar como encargadas"}
                </BotonAccion>
              </>
            )}
            {pestana === "encargado" && (
              <>
                <BotonAccion onClick={() => moverA("llego")} disabled={!elegidas.length || guardando} icon={FaCheck}>
                  Marcar como llegadas
                </BotonAccion>
                <BotonAccion onClick={() => moverA("por_encargar")} disabled={!elegidas.length || guardando} secundario>
                  Volver a Por encargar
                </BotonAccion>
              </>
            )}
            {pestana === "llego" && (
              <BotonAccion onClick={() => moverA("encargado")} disabled={!elegidas.length || guardando} secundario>
                Volver a Encargadas
              </BotonAccion>
            )}
          </div>

          {/* Lista */}
          <div className="flex flex-col gap-2">
            {visibles.map((f) => (
              <label
                key={f.key}
                className={`flex items-center gap-3 bg-white border rounded-xl p-3 cursor-pointer transition-colors ${
                  seleccion.has(f.key) ? "border-orange-500 bg-orange-50" : "border-gray-200"
                }`}
              >
                <input
                  type="checkbox"
                  checked={seleccion.has(f.key)}
                  onChange={() => alternar(f.key)}
                  className="w-5 h-5 accent-orange-500 shrink-0"
                />
                <div className="shrink-0 w-14 h-14 rounded-lg bg-white overflow-hidden border border-gray-100">
                  {f.item.imagen && <img src={f.item.imagen} alt={f.item.nombre} className="w-full h-full object-contain" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">{f.item.nombre}</p>
                  <p className="text-sm text-gray-700">
                    Talle <strong>{f.item.talle}</strong>
                    {Number(f.item.cantidad) > 1 && <> · <strong>x{f.item.cantidad}</strong></>}
                    {f.perss.length === 1 && f.perss[0] && <> · <strong className="text-orange-600">{f.perss[0].texto.toUpperCase()}</strong></>}
                  </p>
                  {f.perss.length > 1 && f.perss.some(Boolean) && (
                    <p className="text-xs text-gray-700">
                      {f.perss.map((p, u) => (
                        <span key={u} className="mr-3">
                          {u + 1}: {p ? <strong className="text-orange-600">{p.texto.toUpperCase()}</strong> : "sin estampa"}
                        </span>
                      ))}
                    </p>
                  )}
                  <p className="text-xs text-gray-500 truncate">
                    {f.cliente ?? "—"} · pedido del {formatearFecha(f.fecha)}
                    {f.estado === "encargado" && ` · encargada el ${formatearFecha(f.item.encargo?.encargadoEl)}`}
                    {f.item.encargo?.importacion && ` · ${nombreImportacion(f.item.encargo.importacion)}`}
                    {f.estado === "llego" && ` · llegó el ${formatearFecha(f.item.encargo?.llegoEl)}`}
                  </p>
                  <LineaPlata pl={plata?.pedidos?.[f.pedidoId]} camisetas={camisetasPorPedido.get(f.pedidoId)} />
                  {pestana === "por_encargar" && usdPorCamiseta && (
                    <p className="text-xs text-gray-500">
                      Dólares a comprar: <strong className="text-gray-800">{dolares(usdPorCamiseta * unidades(f))}</strong>
                      {plata?.dolar && <> ({pesos(usdPorCamiseta * unidades(f) * plata.dolar.naranjax)} hoy)</>}
                    </p>
                  )}
                </div>
              </label>
            ))}
          </div>
        </>
      )}

      {facturaDe && (
        <FacturaBioTrade
          cantidadInicial={facturaDe.cantidad}
          usdCamiseta={facturaDe.usdCamiseta}
          nombre={facturaDe.nombre}
          onCerrar={() => setFacturaDe(null)}
        />
      )}

      {/* Imágenes listas para mandar al proveedor */}
      {imagenes && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center sm:px-4">
          <div className="bg-white w-full sm:max-w-2xl max-h-[90vh] rounded-t-2xl sm:rounded-2xl flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-gray-200">
              <h2 className="font-bold text-gray-900">{imagenes.length === 1 ? "1 imagen" : `${imagenes.length} imágenes`} para el proveedor</h2>
              <button onClick={cerrarImagenes} className="text-gray-500 hover:text-gray-900"><FaTimes /></button>
            </div>

            <div className="overflow-y-auto p-4 grid grid-cols-3 sm:grid-cols-4 gap-2">
              {imagenes.map((img) => (
                <img key={img.url} src={img.url} alt={img.file.name} className="w-full rounded-lg border border-gray-200" />
              ))}
            </div>

            <div className="p-4 border-t border-gray-200 flex flex-col gap-2">
              {puedeCompartir && (
                <button onClick={compartir} className="w-full flex items-center justify-center gap-2 bg-green-600 text-white font-bold py-3 rounded-xl hover:bg-green-500">
                  <FaWhatsapp className="text-lg" /> Compartir por WhatsApp
                </button>
              )}
              <button onClick={descargar} className={`w-full flex items-center justify-center gap-2 font-bold py-3 rounded-xl ${puedeCompartir ? "bg-gray-100 text-gray-700 hover:bg-gray-200" : "bg-green-600 text-white hover:bg-green-500"}`}>
                <FaDownload /> Descargar imágenes
              </button>
              <button
                onClick={() => moverA("encargado")}
                disabled={guardando}
                className="w-full flex items-center justify-center gap-2 border border-orange-500 text-orange-600 font-bold py-3 rounded-xl hover:bg-orange-50 disabled:opacity-50"
              >
                <FaCheck /> Ya las mandé: {nombreNueva ? `guardar como ${nombreNueva}` : "marcarlas como encargadas"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Cómo pagó el cliente, cuánto se deposita y cuándo (datos de Mercado Pago;
// "estimado" si MP no los informó y se calcularon con 7,3% y 18 días)
function LineaPlata({ pl, camisetas }) {
  if (!pl) return null;
  const transferencia = pl.metodo === "Transferencia";
  return (
    <p className="text-xs text-gray-600 mt-0.5">
      <span className={`font-semibold ${transferencia ? "text-green-700" : "text-blue-700"}`}>{pl.metodo}</span>
      {" · "}Pagó <strong className="text-gray-900">{pesos(pl.total)}</strong> con envío
      {camisetas > 1 && <span className="text-gray-400"> (pedido con {camisetas} camisetas)</span>}
      {" · "}
      {transferencia
        ? <span className="text-green-700">ya está en tu cuenta</span>
        : pl.acreditado
          ? <>se acreditaron <strong className="text-gray-900">{pesos(pl.neto)}</strong> el {formatearFecha(pl.acreditacion)}</>
          : <>te depositan <strong className="text-gray-900">{pesos(pl.neto)}</strong> el <strong className="text-gray-900">{formatearFecha(pl.acreditacion)}</strong></>}
      {pl.estimado && <span className="text-gray-400"> (estimado)</span>}
    </p>
  );
}

// Cuántos dólares comprar hoy (al precio de Naranja X) para pagarle al
// proveedor y, cuando llegue el pedido, el flete por kilo. Los dólares no
// dependen de la cotización: el precio en pesos es solo de referencia.
function DolaresEncargo({ filas, seleccionadas, plata, onGuardado }) {
  const [editando,  setEditando]  = useState(null); // "dolar" | "costos"
  const [precioNX,  setPrecioNX]  = useState("");
  const [costos,    setCostos]    = useState(null);
  const [guardando, setGuardando] = useState(false);

  if (!plata?.costos) return null;
  const c = plata.costos;
  const camisetas = filas.reduce((s, f) => s + unidades(f), 0);
  const usdProveedor = camisetas * c.usdCamiseta;
  const usdFlete = camisetas * usdFletePorCamiseta(c);
  const nx = plata.dolar?.naranjax ?? null;
  const enPesos = (usd) => (nx ? pesos(usd * nx) : "—");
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
    <section className="bg-white border border-gray-200 rounded-xl p-4 mb-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold text-gray-900">Dólares para encargar</h2>
        <p className="text-xs text-gray-500">
          {seleccionadas ? "Las" : "Todas las"} {camisetas} camiseta{camisetas !== 1 ? "s" : ""} {seleccionadas ? "seleccionadas" : "por encargar"}
        </p>
      </div>

      <div className="mt-3 flex flex-col gap-1.5 text-sm">
        <div className="flex justify-between gap-3">
          <span className="text-gray-600">Para pagarle al proveedor (1688)</span>
          <span className="text-right"><strong className="text-gray-900">{dolares(usdProveedor)}</strong> <span className="text-gray-400">· {enPesos(usdProveedor)}</span></span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-gray-600">Para el flete (se paga cuando llega)</span>
          <span className="text-right"><strong className="text-gray-900">{dolares(usdFlete)}</strong> <span className="text-gray-400">· {enPesos(usdFlete)}</span></span>
        </div>
        <div className="flex justify-between gap-3 border-t border-gray-200 pt-1.5">
          <span className="font-semibold text-gray-900">Comprar hoy en Naranja X</span>
          <span className="text-right"><strong className="text-orange-600 text-base">{dolares(usdProveedor + usdFlete)}</strong> <span className="text-gray-500">· {enPesos(usdProveedor + usdFlete)}</span></span>
        </div>
      </div>

      {/* Dólar Naranja X */}
      <div className="mt-3 text-xs text-gray-500">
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
          <>No se pudo traer la cotización ahora. Los dólares a comprar están bien igual; solo falta el precio en pesos.</>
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
        Por camiseta: {dolares(c.usdCamiseta)} en 1688 (con comisión) · {String(c.kgCamiseta).replace(".", ",")} kg × {dolares(c.usdKgFlete)} el kg = {dolares(usdFletePorCamiseta(c))} de flete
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

// ─── Pre-alerta de BIO Trade ──────────────────────────────────────────────────
// Arma la factura en PDF (descripción, cantidad, precio unitario y total en USD)
// y muestra lo que pide el formulario de "Nueva Pre-Alerta" en biotrade.com.ar,
// con botón de copiar. BIO Trade no tiene una conexión oficial: la pre-alerta
// se crea a mano en su página.

const numeroAR = (n, dec = 2) => n.toLocaleString("es-AR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
// Acepta "125,30", "1.250,30" y también "125.30"
function leerNumero(s) {
  const t = String(s).trim().replace(/\s/g, "");
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  return /^\d+\.\d{1,2}$/.test(t) ? Number(t) : Number(t.replace(/\./g, ""));
}

function Copiar({ texto }) {
  const [ok, setOk] = useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setOk(true);
      setTimeout(() => setOk(false), 1500);
    } catch {}
  }
  return (
    <button type="button" onClick={copiar} title="Copiar"
      className={`w-7 h-7 shrink-0 flex items-center justify-center rounded-lg ${ok ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500 hover:bg-orange-500 hover:text-black"}`}>
      {ok ? <FaCheck className="text-xs" /> : <FaCopy className="text-xs" />}
    </button>
  );
}

// nombre: el de la importación ("BIO47277 ZEUS 5"), si la factura es de una ya guardada
function FacturaBioTrade({ cantidadInicial, usdCamiseta, nombre, onCerrar }) {
  const [cantidad, setCantidad] = useState(String(cantidadInicial));
  const [total, setTotal] = useState(numeroAR(cantidadInicial * usdCamiseta));

  const cant = parseInt(cantidad) || 0;
  const tot = leerNumero(total);
  const valido = cant > 0 && Number.isFinite(tot) && tot > 0;

  function descargar() {
    if (!valido) return;
    const url = URL.createObjectURL(facturaPdf({ cantidad: cant, totalUsd: tot }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${nombre ?? `factura-1688-${cant}-camisetas`}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // Lo que pide el formulario de BIO Trade, en el mismo orden
  const datos = [
    ["Empresa de envío", "1688", "elegí “Otro” y escribí 1688"],
    ["Tienda", "1688", "elegí “Otro” y escribí 1688"],
    ["Valor en USD", valido ? numeroAR(tot) : "—"],
    ["Producto", "Camisetas de rugby"],
    ["Cantidad", String(cant || "—")],
    ["Instrucciones", "Camisetas réplica"],
    ["Bodega destino", "China (Aéreo)", null, false],
    ["Tipo de envío", "Aéreo", null, false],
  ];

  return (
    <div className="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center justify-center sm:px-4">
      <div className="bg-white w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between p-4 border-b border-gray-200">
          <h2 className="font-bold text-gray-900">Pre-alerta de BIO Trade{nombre && ` · ${nombre}`}</h2>
          <button onClick={onCerrar} className="text-gray-500 hover:text-gray-900"><FaTimes /></button>
        </div>

        <div className="p-4 flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs text-gray-600">
              Camisetas que compraste
              <input type="number" min="1" value={cantidad} onChange={(e) => setCantidad(e.target.value)}
                className="bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:border-orange-500" />
            </label>
            <label className="flex flex-col gap-1 text-xs text-gray-600">
              Total pagado en 1688 (USD)
              <input type="text" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)}
                className="bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:border-orange-500" />
            </label>
          </div>
          {valido && (
            <p className="text-xs text-gray-500 -mt-2">
              Precio unitario: USD {numeroAR(tot / cant, 4)}. Corregí el total si 1688 te cobró otro número.
            </p>
          )}

          <button onClick={descargar} disabled={!valido}
            className="w-full flex items-center justify-center gap-2 bg-orange-500 text-black font-bold py-3 rounded-xl hover:bg-orange-400 disabled:opacity-50">
            <FaDownload /> Descargar factura (PDF)
          </button>

          <div>
            <p className="text-xs text-gray-500 font-medium mb-2">
              En biotrade.com.ar → Pre-Alertas → Nueva, completá con esto (más el número de seguimiento de 1688):
            </p>
            <div className="flex flex-col gap-1.5">
              {datos.map(([label, valor, nota, copiable = true]) => (
                <div key={label} className="flex items-center gap-2 text-sm">
                  {copiable ? <Copiar texto={valor} /> : <span className="w-7 shrink-0" />}
                  <span className="text-gray-500 shrink-0">{label}:</span>
                  <span className="text-gray-900 font-medium">{valor}</span>
                  {nota && <span className="text-xs text-gray-400 truncate">({nota})</span>}
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-2">Seguro: no. En “Adjuntar factura” subí el PDF que descargaste.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function BotonAccion({ onClick, disabled, icon: Icon, spin = false, secundario = false, children }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-lg transition-colors disabled:opacity-40 ${
        secundario ? "bg-gray-100 text-gray-700 hover:bg-gray-200" : "bg-orange-500 text-black hover:bg-orange-400"
      }`}
    >
      {Icon && <Icon className={spin ? "animate-spin" : ""} />}
      {children}
    </button>
  );
}
