// Correo Argentino — API MiCorreo (manual "API MiCorreo", 2025). Solo servidor.
//
// Claves: las da Correo y se cargan en Vercel, nunca en el código:
//   MICORREO_USUARIO y MICORREO_CLAVE
//   MICORREO_AMBIENTE (opcional): "produccion" o "prueba". Si no está, se
//   prueba primero producción y, si Correo no acepta las claves, prueba.
// Con esas claves se pide un token (POST /token con Basic Auth) que dura unas
// horas y queda en memoria. La cuenta de MiCorreo de la tienda se conecta una
// sola vez desde Admin → Configuración (POST /users/validate con su mail y
// contraseña, que no se guardan): queda solo el número de cliente
// (configuracion.micorreo_cuenta). Lo cargado desde Pedidos queda en
// configuracion.micorreo_envios. Las dos claves son privadas (/api/config).
import { supabaseAdmin } from "@/lib/supabase";
import { leerConfigJSON } from "@/lib/carritosServidor";

const BASES = {
  produccion: "https://api.correoargentino.com.ar/micorreo/v1",
  prueba: "https://apitest.correoargentino.com.ar/micorreo/v1",
};

export const CLAVE_CUENTA = "micorreo_cuenta"; // { customerId, email, ambiente, conectada }
export const CLAVE_ENVIOS = "micorreo_envios"; // { pedidoId: { fecha, ambiente } }

export class ErrorCorreo extends Error {
  constructor(mensaje, status = 502) {
    super(mensaje);
    this.status = status;
  }
}

// Sin espacios de más (es fácil que se cuelen al pegarlas en Vercel)
const usuario = () => String(process.env.MICORREO_USUARIO ?? "").trim();
const clave = () => String(process.env.MICORREO_CLAVE ?? "").trim();

export const clavesCargadas = () => Boolean(usuario() && clave());

let sesion = null; // { ambiente, token, vence }

async function pedir(url, opciones) {
  try {
    return await fetch(url, { ...opciones, cache: "no-store", signal: AbortSignal.timeout(20000) });
  } catch {
    throw new ErrorCorreo("No se pudo conectar con Correo Argentino. Probá de nuevo en un rato.", 503);
  }
}

// Lo que contestó Correo, corto y sin nada privado (para el diagnóstico)
function resumen(json, texto) {
  if (json?.message || json?.error) return String(json.message || json.error).slice(0, 120);
  const titulo = String(texto).match(/<title>([^<]*)<\/title>/i)?.[1];
  if (titulo) return `página web: ${titulo.trim().slice(0, 80)}`;
  return String(texto).replace(/\s+/g, " ").trim().slice(0, 80) || "respuesta vacía";
}

async function pedirToken(ambiente) {
  const basic = Buffer.from(`${usuario()}:${clave()}`).toString("base64");
  let res;
  try {
    res = await fetch(`${BASES[ambiente]}/token`, {
      method: "POST",
      headers: { Authorization: `Basic ${basic}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    return { status: 0, detalle: `no respondió (${err?.cause?.code || err?.name || "error de red"})` };
  }
  const texto = await res.text().catch(() => "");
  let d = null;
  try { d = JSON.parse(texto); } catch { /* no es JSON */ }
  if (!res.ok || !d?.token) return { status: res.status, detalle: resumen(d, texto) };
  // "expires" viene en hora argentina ("2022-04-26 21:16:20"): se usa hasta 5 minutos antes
  const vence = Date.parse(String(d.expires ?? "").replace(" ", "T") + "-03:00") - 5 * 60_000;
  const ahora = Date.now();
  return { token: d.token, vence: vence > ahora + 60_000 ? Math.min(vence, ahora + 2 * 3600_000) : ahora + 30 * 60_000 };
}

export async function conectar() {
  if (!clavesCargadas()) {
    throw new ErrorCorreo("Faltan las claves de Correo Argentino en Vercel (MICORREO_USUARIO y MICORREO_CLAVE).", 400);
  }
  if (sesion && sesion.vence > Date.now()) return sesion;
  const fijo = String(process.env.MICORREO_AMBIENTE ?? "").trim().toLowerCase();
  const intentos = [];
  for (const ambiente of BASES[fijo] ? [fijo] : ["produccion", "prueba"]) {
    const r = await pedirToken(ambiente);
    if (r.token) return (sesion = { ambiente, token: r.token, vence: r.vence });
    intentos.push({ ambiente, status: r.status, detalle: r.detalle });
  }
  const err = new ErrorCorreo(intentos.some((i) => i.status === 401)
    ? "Correo Argentino no aceptó el usuario y la clave cargados en Vercel."
    : "Correo Argentino no dejó conectar a la web. Probá de nuevo en un rato.");
  err.intentos = intentos; // qué contestó cada ambiente (se muestra en Configuración)
  throw err;
}

// Llama a la API con el token; si venció, pide otro y reintenta una vez
async function llamar(ruta, body, reintento = true) {
  const { ambiente, token } = await conectar();
  const res = await pedir(BASES[ambiente] + ruta, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 401 && reintento) {
    sesion = null;
    return llamar(ruta, body, false);
  }
  const texto = await res.text();
  let datos = null;
  try { datos = JSON.parse(texto); } catch { /* respuesta sin JSON */ }
  if (!res.ok) {
    const motivo = datos?.message || datos?.error || `error ${res.status}`;
    throw new ErrorCorreo(`Correo Argentino respondió: ${motivo}`, res.status === 404 ? 404 : 502);
  }
  return datos ?? {};
}

// Número de cliente de una cuenta de MiCorreo (mail y contraseña con que se entra a MiCorreo)
export async function validarCuenta(email, password) {
  const d = await llamar("/users/validate", { email, password });
  if (!d.customerId) throw new ErrorCorreo("Correo Argentino no devolvió el número de cliente.");
  return { customerId: String(d.customerId), ambiente: sesion?.ambiente ?? null };
}

// Precio de un envío (domicilio y sucursal). Se usa para probar que la cuenta funciona.
export function cotizar(customerId, { cpOrigen, cpDestino, peso, alto, ancho, largo }) {
  return llamar("/rates", {
    customerId,
    postalCodeOrigin: cpOrigen,
    postalCodeDestination: cpDestino,
    dimensions: { weight: peso, height: alto, width: ancho, length: largo },
  });
}

// Carga un envío en MiCorreo (cuerpo armado con envioParaCorreo de lib/miCorreoEnvio.js)
export const importarEnvio = (cuerpo) => llamar("/shipping/import", cuerpo);

// ── Datos guardados en configuracion ─────────────────────────────────────────
export const leerCuenta = () => leerConfigJSON(supabaseAdmin(), CLAVE_CUENTA);
export const leerEnvios = () => leerConfigJSON(supabaseAdmin(), CLAVE_ENVIOS);

async function guardarJSON(clave, obj) {
  const db = supabaseAdmin();
  const valor = JSON.stringify(obj);
  const { data: existe } = await db.from("configuracion").select("clave").eq("clave", clave).maybeSingle();
  const { error } = existe
    ? await db.from("configuracion").update({ valor }).eq("clave", clave)
    : await db.from("configuracion").insert({ clave, valor });
  if (error) throw new Error(error.message);
}

export const guardarCuenta = (cuenta) => guardarJSON(CLAVE_CUENTA, cuenta);

// Marca el pedido como cargado en MiCorreo (se olvidan los de más de un año)
export async function marcarCargado(pedidoId, dato) {
  const envios = await leerEnvios();
  const limite = new Date(Date.now() - 365 * 864e5).toISOString();
  for (const [id, e] of Object.entries(envios)) if (!e?.fecha || e.fecha < limite) delete envios[id];
  envios[pedidoId] = dato;
  await guardarJSON(CLAVE_ENVIOS, envios);
}
