import { NextResponse } from "next/server";
import { ErrorCorreo, clavesCargadas, conectar, validarCuenta, cotizar, leerCuenta, leerEnvios, guardarCuenta } from "@/lib/miCorreo";
import { PAQUETE } from "@/lib/miCorreoEnvio";

// Conexión con Correo Argentino (MiCorreo), ver lib/miCorreo.js.
export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store" };

// GET: estado de la conexión y pedidos ya cargados (Admin → Pedidos y Configuración).
// Con ?probar=1 además pide un token a Correo y, si la cuenta está conectada,
// una cotización de prueba (no carga nada).
export async function GET(request) {
  const probar = new URL(request.url).searchParams.has("probar");
  const [cuenta, envios] = await Promise.all([leerCuenta(), leerEnvios()]);
  const estado = {
    claves: clavesCargadas(),
    cuenta: cuenta.customerId
      ? { email: cuenta.email, customerId: cuenta.customerId, ambiente: cuenta.ambiente, conectada: cuenta.conectada }
      : null,
    envios,
  };

  if (probar && estado.claves) {
    try {
      estado.ambiente = (await conectar()).ambiente;
      estado.clavesOk = true;
    } catch (err) {
      estado.clavesOk = false;
      estado.error = err.message;
      estado.intentos = err.intentos ?? null;
    }
    if (estado.clavesOk && estado.cuenta && estado.cuenta.ambiente === estado.ambiente) {
      try {
        await cotizar(estado.cuenta.customerId, {
          cpOrigen: "1425", cpDestino: "5000",
          peso: PAQUETE.gramosPorUnidad, alto: PAQUETE.altoMinimo, ancho: PAQUETE.ancho, largo: PAQUETE.largo,
        });
        estado.cuentaOk = true;
      } catch (err) {
        estado.cuentaOk = false;
        estado.errorCuenta = err.message;
      }
    }
  }
  return NextResponse.json(estado, { headers: NO_CACHE });
}

// POST { email, password }: conecta la cuenta de MiCorreo de la tienda. La
// contraseña solo se usa para pedirle a Correo el número de cliente: no se guarda.
export async function POST(request) {
  const { email, password } = await request.json().catch(() => ({}));
  const mail = String(email ?? "").trim().toLowerCase();
  if (!mail || !password) {
    return NextResponse.json({ error: "Escribí el mail y la contraseña con que entrás a MiCorreo." }, { status: 400, headers: NO_CACHE });
  }
  try {
    const { customerId, ambiente } = await validarCuenta(mail, String(password));
    await guardarCuenta({ customerId, email: mail, ambiente, conectada: new Date().toISOString() });
    return NextResponse.json({ ok: true }, { headers: NO_CACHE });
  } catch (err) {
    const status = err instanceof ErrorCorreo ? err.status : 500;
    if (status === 404) {
      return NextResponse.json({ error: "Correo Argentino no encontró esa cuenta: revisá el mail y la contraseña de MiCorreo." }, { status: 400, headers: NO_CACHE });
    }
    console.error("[micorreo] conectar cuenta:", err.message);
    return NextResponse.json({ error: err.message }, { status, headers: NO_CACHE });
  }
}
