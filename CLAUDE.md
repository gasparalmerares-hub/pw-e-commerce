# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proyecto

Camisetas Zeus (camisetaszeus.com): tienda de camisetas de rugby para Argentina. Next.js 14 (App Router, JavaScript sin TypeScript), Tailwind, Supabase (base de datos), MercadoPago (pagos), Cloudinary (imágenes), Resend (mails) y Meta Pixel / Conversions API. Se despliega en Vercel: cada push a GitHub publica automáticamente. Todo el código, los textos de la interfaz y los nombres de variables y columnas están en español: mantener eso.

La dueña o el dueño de la tienda no es programador: explicar los cambios en lenguaje simple.

## Flujo de trabajo con git (obligatorio)

Hay más de una persona trabajando en este repo (la dueña o el dueño con Claude, y el programador).
- **Al empezar**, correr `git pull` para traer los cambios de otros antes de tocar nada.
- **Al terminar**, siempre hacer `git commit` y `git push` a `main`. Cada push publica automáticamente en camisetaszeus.com vía Vercel, así que conviene correr `npm run build` antes de pushear para no romper la web.

## Comandos

- `npm run dev`: servidor local en http://localhost:3000
- `npm run build` / `npm start`
- `npm run lint`: `next lint` (usa `next/core-web-vitals`; la regla `no-img-element` está desactivada a propósito)
- No hay tests automatizados.

Las variables de entorno van en `.env.local` (no se versiona). La lista completa está en `MIGRACION.md` (paso 1).

## Arquitectura

**Dos tablas de productos con reglas distintas:**
- `productos_stock` → `/stock`: envío inmediato, stock real por talle (`stock_por_talle` JSONB). La columna `stock` es derivada: el admin no la pide y la guarda como suma de los talles activos (`ProductoPanel.js`). Si `tipo_variante === "color"` o `seccion === "bucal"`, la variante es un color y no un talle.
- `productos_catalogo` → `/catalogo` y `/kids` (`seccion === "kids"`): se venden por encargo y **nunca descuentan stock**.
- Las rutas de admin reciben la tabla por URL (`/api/admin/productos/[tabla]`, `tabla` ∈ `stock|catalogo`) y la traducen con `nombreTabla()`.
- `data/productos.js` y `data/productosStock.js` son datos de prueba viejos que nada importa. Los productos se leen de Supabase.

Otras tablas: `pedidos`, `configuracion` (clave/valor: `precio_envio` general, `precio_envio_provincias` JSON por provincia y `precio_estampa`; la regla del envío está en `lib/envio.js` y la usan el checkout y las dos API que crean pedidos) y `paginas_especiales` (Mystery Futbox, Griptec). El esquema está repartido en varios `supabase*.sql` en la raíz, que se corren a mano en el SQL Editor de Supabase. No hay herramienta de migraciones.

**Clientes de Supabase (`lib/supabase.js`):** `supabase` usa la clave publishable y sirve para las lecturas de páginas públicas. `supabaseAdmin()` usa la service role y va **solo** en rutas de API del servidor.

**Flujo de compra:**
1. El carrito es solo del navegador (`context/CartContext.js`, se guarda en localStorage con la clave `zeus_cart`). Cada ítem guarda `tabla`, `seccion` y `descuentoTransferencia`.
2. Pago con MercadoPago: `/api/create-preference` inserta el pedido `pendiente`, crea la preferencia con `external_reference = pedido.id` y arma `notification_url` con el host de la request (MercadoPago no sigue redirecciones, así que no conviene usar `NEXT_PUBLIC_URL`).
   - Tarjeta dentro del checkout: con la public key de MP (en `components/PagoTarjeta.js`, se puede pisar con `NEXT_PUBLIC_MP_PUBLIC_KEY`; no es secreta), el botón naranja muestra el formulario de Mercado Pago (`components/PagoTarjeta.js`, Card Payment Brick, fuera del `<form>` del checkout) y `/api/pagos/tarjeta` crea el pago con la API de pagos (`external_reference` = pedido, reusa el pedido si la tarjeta anterior se rechazó y muestra el motivo). Precio y pedido salen de `lib/pedidoTienda.js`, que comparte con `create-preference`. "Prefiero pagar con mi cuenta de Mercado Pago" sigue yendo a la página de MP.
3. `/api/webhook` verifica el pago contra la API de MercadoPago. Es idempotente gracias a `stock_descontado` y `payment_id`, y si el pedido no existe lo reconstruye. Después descuenta stock (solo de `productos_stock`), manda el evento Purchase a Meta (`lib/metaConversions.js`) y el mail de confirmación (`lib/emailConfirmacion.js`).
4. Transferencia: `/api/pedidos/transferencia` inserta el pedido `pendiente_transferencia` y, si el CHECK de la base lo rechaza, usa `pendiente` con el prefijo `[TRANSFERENCIA]` en `observaciones`. El admin lo marca `pagado` (`PATCH /api/admin/pedidos/[id]`), lo que dispara el mismo descuento de stock, el evento a Meta y el mail, una sola vez.
- La lógica de descuento de stock está **duplicada** en el webhook y en `admin/pedidos/[id]`: si se cambia, cambiarla en los dos lugares.
- Encargos al proveedor (`/admin/encargos`, **solo minorista**): lista los items con `tabla === "productos_catalogo"` de pedidos `pagado` que no son mayoristas (`esPedidoMayorista`). El estado frente al proveedor vive en el propio item (`item.encargo = { estado: "encargado"|"llego", encargadoEl, llegoEl }`, sin campo = por encargar) y se cambia con `PATCH /api/admin/encargos`. La página arma en el navegador (canvas) una imagen por camiseta con foto + talle + nombre + #número para mandar al proveedor. Plata de cada encargo: `GET /api/admin/encargos/plata` da por pedido cómo pagó, cuánto pagó, cuánto se deposita y cuándo (datos reales de Mercado Pago por `payment_id`; si no hay, estimado con 7,3% (lo que MP descuenta de verdad con tarjeta: comisión + retenciones) y 18 días; transferencia = ya acreditada) y, en la pestaña Por encargar, los dólares a comprar hoy: proveedor 1688 + flete por kg (costos en `configuracion.costos_encargo`, editables ahí) y el dólar de Naranja X estimado como mayorista × calibración (`configuracion.dolar_naranjax`, se corrige con el precio de la app). Naranja X no publica su cotización fuera de la app. Lógica en `lib/encargoCostos.js`.
- Los parches o estampados se guardan en cada item (`item.personalizacion = { nombre, numero }`, pedidos nuevos) y además como texto en `observaciones` (pedidos viejos solo tienen el texto; `lib/personalizacion.js` lee ambos). Se cobran como ítem `estampa`. El envío es el ítem `envio`. Los dos se saltean al descontar stock.

**Códigos de descuento (Admin → Configuración):** porcentaje sobre el precio de cada producto (no envío ni parches) que se SUMA al descuento por transferencia (se aplica sobre el precio con transferencia). Se guardan en `configuracion.codigos_descuento` (JSON `{ CODIGO: { porcentaje, activo, vence, maxUsos, soloClientes, creado } }`, oculto en `/api/config`; admin en `/api/admin/codigos` y `app/admin/_components/CodigosDescuento.js`). El checkout los valida con `POST /api/codigos`, y `create-preference`, `pagos/tarjeta` y `pedidos/transferencia` los vuelven a validar y aplicar en el servidor (`lib/codigosServidor.js`; cálculo compartido en `lib/codigos.js`). Con `soloClientes` solo lo puede usar un email que ya tiene un pedido pagado (el checkout manda el email al aplicarlo y las API lo revisan con `comprador.email`). El pedido guarda `[CODIGO X -N%]` en `observaciones` y los items con el precio cobrado (`precioSinCodigo` / `precioTransfSinCodigo` el de lista). Los usos cuentan solo pedidos pagados.

**Correo Argentino (MiCorreo):** botón "Enviar a MiCorreo" en Admin → Pedidos, solo en pedidos `pagado`/`enviado` y **nunca automático** (lo decide el admin pedido por pedido: los de encargo se despachan cuando llega la camiseta). `POST /api/admin/pedidos/[id]/correo` arma el envío con `lib/miCorreoEnvio.js` (a domicilio, Correo Argentino Clásico `CP`, 100 g y 2 cm de alto por camiseta en 30 × 25 cm, valor declarado fijo $20.000 por envío (los dos los decidió el dueño), provincia con el código de una letra de Correo, CP de 4 números) y lo carga con `POST /shipping/import` (`lib/miCorreo.js`, token por Basic Auth); después se paga y se imprime la etiqueta en MiCorreo. La API no tiene campo de observaciones (ni en el manual que mandó Correo ni en el publicado en su web): la nota del cliente (`notaDelCliente()`, sin las marcas internas) sale en "Datos de envío" para copiarla y pegarla en MiCorreo antes de pagar, y la confirmación del botón lo recuerda. MiCorreo acepta hasta 30 caracteres ahí, espacios incluidos (`MAX_OBSERVACIONES`, lo midió el dueño): el casillero del checkout no deja escribir más y el panel avisa si un pedido viejo trae una más larga. MiCorreo además borra solo los signos que no sean letras, números, espacios, puntos o comas. Claves `MICORREO_USUARIO` / `MICORREO_CLAVE` en Vercel (`MICORREO_AMBIENTE` = `produccion`|`prueba` opcional; si no está, prueba producción y después prueba). La cuenta de MiCorreo de la tienda se conecta una vez en Admin → Configuración (`app/admin/_components/CorreoArgentino.js` → `/api/admin/correo`, que usa `/users/validate`; la contraseña no se guarda) y queda en `configuracion.micorreo_cuenta` (`{ customerId, email, ambiente }`); lo cargado queda en `configuracion.micorreo_envios` (id → `{ fecha, ambiente }`). Las dos claves son privadas en `/api/config`. Manual: `apiMiCorreo.pdf` (Descargas del dueño).

**Carritos abandonados (Admin → Carritos):** `GET /api/admin/carritos` junta los pedidos minoristas en `pendiente` de los últimos 90 días (fue a Mercado Pago y no pagó, transferencia sin pagar, o `[CARRITO]`), uno por persona, marcando si ya compró (desde 2 días antes del abandono). "Contactado" se guarda en `configuracion.carritos_contactados` (JSON id → fecha, vía `POST /api/admin/carritos`), clave que `/api/config` no expone. Los `[CARRITO]` los guarda el checkout apenas hay teléfono o mail (`POST /api/carritos`, público, solo toca filas `[CARRITO]`) y se borran al crear el pedido real (`lib/carritosServidor.js` en `create-preference` y `pedidos/transferencia`). `GET /api/admin/pedidos` no los muestra (solo pendientes con `[TRANSFERENCIA]` o `[MAYORISTA]`). La lista la arma `carritosAbandonados()` en `lib/carritosServidor.js`.
- **Mail de recordatorio automático** (`lib/recordatorioCarrito.js`, cron diario `/api/cron/carritos` a las 13 UTC): una sola vez por persona, entre 2 y 48 h después, a carritos `[CARRITO]` o de Mercado Pago con mail válido que no compraron, no están marcados "Contactado" y no tienen un pago de MP en curso (`lib/mpPagos.js`). Transferencias no (se siguen por WhatsApp). Lo enviado queda en `configuracion.carritos_mail_enviado` (email → fecha, oculto en `/api/config`) y se ve como chip en Admin → Carritos. El botón lleva a `/carrito?recuperar=<id>`, que pide a `GET /api/carritos?id=` los productos con precio y stock de hoy (`itemsVigentes()`). Para revisar sin mandar: `/api/admin/carritos/recordatorio` (próximos) y `?ver=<id>` (cómo se ve). `/api/admin/carritos/mercadopago?dias=30` muestra por qué no se pagaron los pedidos que fueron a MP (intentos y rechazos).

**Mayorista (`/mayorista`, en el menú):** dos modalidades en USD por escalas (`lib/mayorista.js`, mínimo 10): Pedido a medida (público; catálogo, personalización +USD 1 por nombre/número, seña 60%, carga de 100 con contador `camisetasEnCarga` + `configuracion.carga_ajuste` que solo se ve en la tarjeta de Admin → Encargos (el público ya no ve la barra), cuyo botón "Vaciar carga" marca esas camisetas como encargadas y vuelve el ajuste a 0) y Stock (oculto salvo `configuracion.mayorista_stock_publico = "si"`, casilla en Admin → Configuración; vista previa en `/mayorista#stock`). `POST /api/pedidos/mayorista` recalcula stock, escala y dólar blue (`lib/dolar.js`, dolarapi.com) en el servidor y guarda el pedido como `pendiente_transferencia` con `[MAYORISTA]` en `observaciones` (`metodo_pago: "mayorista"`, items con `precio` en pesos y `precioUSD`). El stock se descuenta al marcarlo pagado, como las transferencias. El cliente manda el detalle por WhatsApp y las fotos armadas con `lib/imagenCamiseta.js` (compartido con Encargos).

**Meta (pixel + Conversions API):** el Purchase lo manda el servidor (`lib/metaConversions.js`) desde el webhook de MP y al marcar un pedido "pagado"; el navegador lo manda solo en `/checkout/exito` con pago aprobado (mismo `event_id` = id del pedido, Meta deduplica). Al crear cada pedido se guardan `_fbp`, `_fbc`, user agent e IP al final de `observaciones` como `[META:...]` (`lib/metaAtribucion.js`); `GET /api/admin/pedidos` lo quita. Los pedidos mayoristas no se informan salvo que `configuracion.meta_mayoristas = "si"` (casilla en Admin → Configuración). Requiere `META_CONVERSIONS_TOKEN` en Vercel (token de usuario del sistema "Conversions API System User"); `/api/admin/meta-diagnostico` verifica que esté y sea válido.

**Google Analytics 4:** ID `G-PG1T4EF6ED` (`lib/ga.js`, `components/GoogleAnalytics.js`). Las vistas de página las cuenta GA solo con la medición mejorada (incluye cambios de ruta); `view_item`, `add_to_cart`, `begin_checkout` y `purchase` salen desde las mismas funciones de `lib/fbpixel.js`; el checkout manda además (solo a GA) `add_shipping_info` al completar todos los datos y `add_payment_info` con `payment_type` al tocar un botón de pago, para ver el embudo paso a paso. La compra confirmada también la manda el servidor (`lib/gaServer.js`, Measurement Protocol) en los mismos dos lugares que Meta y TikTok, con `transaction_id` = id del pedido para que GA no la cuente dos veces; usa las cookies `_ga` y `_ga_PG1T4EF6ED` guardadas en `[META:...]`. Requiere `GA_API_SECRET` en Vercel; `/api/admin/ga-diagnostico` manda un evento de prueba.

**TikTok (pixel + Events API):** espejo de Meta. Pixel `DB2J553C77UA626EHHE0` (`lib/ttpixel.js`, `components/TikTokPixel.js`); los eventos del navegador salen desde las mismas funciones de `lib/fbpixel.js` (compra = `CompletePayment`). La compra confirmada la manda el servidor con `lib/tiktokEvents.js` en los mismos dos lugares que Meta, con el mismo `event_id`. `[META:...]` también guarda la cookie `_ttp` y `ttclid` (cookie que guarda `TikTokPixel` al llegar desde un anuncio). Requiere `TIKTOK_EVENTS_TOKEN` en Vercel; `/api/admin/tiktok-diagnostico?test_event_code=...` lo prueba.

**Cuotas:** hasta `MAX_CUOTAS` (`lib/cuotas.js`), con interés a cargo del comprador (la tienda cobra lo mismo que en 1 pago). La preferencia de MP usa ese máximo, y `/api/cuotas?monto=` consulta las tasas reales de la cuenta (Visa y Mastercard, cache 1 h) para la tabla `components/CuotasMP.js` de las páginas de producto. No mostrar "precio ÷ cuotas": no hay cuotas sin interés.

**Admin (`/admin`, `/api/admin/*`):** `middleware.js` compara la cookie `admin_session` con `ADMIN_SESSION_SECRET`. Solo `GET /api/admin/pedidos` acepta además el header `x-api-key` (`AUTOMATION_API_KEY`), que usa el Google Apps Script del cliente. La edición de productos vive en `app/admin/_components/ProductoPanel.js`. Las subidas van a Cloudinary (`/api/admin/upload`, carpeta `productos`).

## Restricciones de costo y hosting (planes gratuitos)

- `next.config.mjs` usa `images.unoptimized: true` para no consumir transformaciones de Vercel. Las imágenes ya vienen optimizadas desde Cloudinary.
- Las imágenes tienen caché inmutable de 1 año. No agregar caché a rutas de páginas (antes dejaba páginas viejas congeladas).
- El cron de `vercel.json` llama a `/api/keepalive` una vez por día para que Supabase no pause el proyecto, y a `/api/cron/carritos` (mail de recordatorio). En el plan Hobby los crons corren como mucho una vez por día y en algún momento de esa hora.
- El repo fue público: nunca hardcodear secretos (los scripts leen `.env.local`).

## Scripts (`scripts/`)

Son mantenimiento de una sola vez y se corren a mano: Python para las imágenes (compresión, quitar fondos, migración a Cloudinary) y `seed-catalogo.mjs` para cargar productos. `migrar-cloudinary.py` es un simulacro por defecto y solo cambia datos con `--ejecutar` o `--revertir`.

## Otros documentos

- `MIGRACION.md`: guía para pasar el proyecto a las cuentas del cliente, con la lista de variables de entorno.
- `PROMPTS.md`: historial de los prompts con que se construyó el sitio. No son instrucciones actuales.
