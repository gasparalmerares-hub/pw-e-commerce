"use client";

import { useState, useEffect } from "react";
import { FaSpinner, FaCheckCircle, FaExclamationCircle } from "react-icons/fa";

// Admin → Configuración → Correo Argentino (ver lib/miCorreo.js). Dos pasos:
// 1) las claves de la API, que se cargan en Vercel (acá solo se ve si andan) y
// 2) la cuenta de MiCorreo de la tienda, que se conecta con su mail y
//    contraseña (la contraseña no se guarda). Con las dos, Admin → Pedidos
//    muestra el botón "Enviar a MiCorreo".

const inputClass =
  "bg-gray-100 border border-gray-300 rounded-lg px-3 py-2 text-gray-900 text-sm placeholder-gray-400 focus:outline-none focus:border-orange-500 transition-colors w-full";

function Paso({ ok, titulo, children }) {
  return (
    <div className="flex items-start gap-3">
      {ok
        ? <FaCheckCircle className="text-green-600 mt-0.5 shrink-0" />
        : <FaExclamationCircle className="text-yellow-500 mt-0.5 shrink-0" />}
      <div className="flex-1 min-w-0 text-sm text-gray-700">
        <p className="font-semibold text-gray-900">{titulo}</p>
        {children}
      </div>
    </div>
  );
}

export default function CorreoArgentino() {
  const [estado,    setEstado]    = useState(null);
  const [form,      setForm]      = useState({ email: "", password: "" });
  const [cambiando, setCambiando] = useState(false);
  const [enviando,  setEnviando]  = useState(false);
  const [error,     setError]     = useState(null);

  async function cargar() {
    try {
      const r = await fetch(`/api/admin/correo?probar=1&t=${Date.now()}`, { cache: "no-store" });
      setEstado(r.ok ? await r.json() : { errorCarga: true });
    } catch {
      setEstado({ errorCarga: true });
    }
  }

  useEffect(() => { cargar(); }, []);

  async function conectarCuenta(e) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await fetch("/api/admin/correo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "No se pudo conectar la cuenta.");
      setForm({ email: "", password: "" });
      setCambiando(false);
      await cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  const cuenta = estado?.cuenta;
  const otroAmbiente = cuenta && estado?.ambiente && cuenta.ambiente !== estado.ambiente;
  const mostrarForm = estado?.clavesOk && (!cuenta || cambiando || otroAmbiente);

  return (
    <section className="bg-white border border-gray-200 rounded-2xl p-6 flex flex-col gap-4 mt-6">
      <div>
        <h2 className="text-base font-bold text-gray-900">Correo Argentino (MiCorreo)</h2>
        <p className="text-xs text-gray-500 mt-1">
          Con esto conectado, cada pedido pagado tiene el botón <strong>Enviar a MiCorreo</strong> en Pedidos: carga el envío con los datos del cliente y después lo pagás e imprimís la etiqueta en MiCorreo, como siempre.
        </p>
      </div>

      {!estado ? (
        <div className="flex items-center gap-2 text-sm text-gray-500">
          <FaSpinner className="animate-spin text-orange-500" /> Probando la conexión con Correo…
        </div>
      ) : estado.errorCarga ? (
        <p className="text-sm text-red-600">No se pudo revisar la conexión. Recargá la página.</p>
      ) : (
        <>
          <Paso ok={estado.clavesOk} titulo="1. Claves de Correo (en Vercel)">
            {!estado.claves ? (
              <p className="text-xs text-gray-500 mt-0.5">
                Todavía no están. En Vercel → Settings → Environment Variables cargá <strong>MICORREO_USUARIO</strong> y <strong>MICORREO_CLAVE</strong> con el usuario y la clave que te mandó Correo.
              </p>
            ) : estado.clavesOk ? (
              <p className="text-xs text-gray-500 mt-0.5">
                Funcionan{estado.ambiente === "prueba"
                  ? <> — son de <strong>prueba</strong>: lo que se cargue no son envíos reales.</>
                  : "."}
              </p>
            ) : (
              <>
                <p className="text-xs text-red-600 mt-0.5">{estado.error}</p>
                {estado.intentos?.length > 0 && (
                  <ul className="text-xs text-gray-500 mt-1 flex flex-col gap-0.5">
                    {estado.intentos.map((i) => (
                      <li key={i.ambiente}>
                        Servicio {i.ambiente === "prueba" ? "de prueba" : "real"}: {i.status ? `error ${i.status}` : "no respondió"}{i.detalle ? ` — ${i.detalle}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Paso>

          <Paso ok={estado.cuentaOk} titulo="2. Tu cuenta de MiCorreo">
            {!estado.clavesOk && !cuenta && (
              <p className="text-xs text-gray-500 mt-0.5">Se conecta cuando las claves funcionen.</p>
            )}
            {cuenta && !mostrarForm && (
              <div className="text-xs text-gray-500 mt-0.5 flex flex-col gap-1">
                <p>
                  Conectada: <strong className="text-gray-700">{cuenta.email}</strong> (cliente N° {cuenta.customerId}).{" "}
                  <button type="button" onClick={() => setCambiando(true)} className="underline hover:text-orange-600">Cambiar</button>
                </p>
                {estado.errorCuenta && <p className="text-red-600">{estado.errorCuenta}</p>}
              </div>
            )}
            {otroAmbiente && (
              <p className="text-xs text-yellow-700 mt-0.5">Cambiaron las claves de Correo: volvé a conectar la cuenta.</p>
            )}
            {mostrarForm && (
              <form onSubmit={conectarCuenta} className="flex flex-col gap-2 mt-2">
                <input
                  type="email" required autoComplete="off" placeholder="Mail con que entrás a MiCorreo"
                  value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={inputClass}
                />
                <input
                  type="password" required autoComplete="new-password" placeholder="Contraseña de MiCorreo"
                  value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className={inputClass}
                />
                <p className="text-xs text-gray-500">
                  La contraseña no se guarda: solo se usa una vez para pedirle a Correo tu número de cliente.
                </p>
                {error && <p className="text-xs text-red-600">{error}</p>}
                <div className="flex items-center gap-3">
                  <button
                    type="submit" disabled={enviando}
                    className="flex items-center gap-2 bg-orange-500 text-black font-bold text-sm px-4 py-2 rounded-lg hover:bg-orange-400 transition-colors disabled:opacity-50"
                  >
                    {enviando && <FaSpinner className="animate-spin" />}
                    {enviando ? "Conectando…" : "Conectar cuenta"}
                  </button>
                  {cuenta && cambiando && (
                    <button type="button" onClick={() => { setCambiando(false); setError(null); }} className="text-xs text-gray-500 underline">
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
            )}
          </Paso>
        </>
      )}
    </section>
  );
}
