# Privacidad

Entreno guarda tu rutina, tus series, tu peso, tus medidas y tus molestias **solo en tu dispositivo**. No hay cuentas, analítica, cookies ni publicidad, y la app no envía tus entrenos a ningún sitio salvo, si la activas, la copia en la nube cifrada en tu dispositivo. Las copias que exportas las guardas tú donde quieras; la copia cifrada usa AES-256 con una contraseña que no se guarda.

## Vídeos de técnica

Si tu perfil incluye vídeos de Google Drive, la app no contacta con Google hasta que tocas «Ver el vídeo de la técnica». Al tocarlo, el vídeo se carga desde Google Drive y se aplica la política de privacidad de Google.

## Fotos de progreso (opcional)

Las fotos que añadas se reducen y se guardan solo en tu dispositivo. No se envían a ningún servidor ni van en las copias, tampoco en la copia en la nube. Si borras tus datos o la app, se borran.

## Pasos y calorías de Salud (opcional)

Si usas el atajo «Salud a Entreno», el atajo lee en tu iPhone los pasos y la energía activa del día y los copia al portapapeles. Entreno solo los lee cuando tocas «Traer de Salud», y los guarda en tu dispositivo. No se envían a ningún servidor; si tienes la copia en la nube, viajan dentro de ella, cifrados.

## Copia en la nube (opcional)

Si activas la copia en la nube, tus datos se cifran en tu dispositivo con AES-256-GCM antes de salir de él. La clave se obtiene de tu contraseña y de un código de recuperación con PBKDF2-SHA256 (600.000 iteraciones) y no se envía nunca. El servidor está en Supabase (Unión Europea, París).

| Qué se guarda | Para qué | Cuánto tiempo |
|---|---|---|
| Tus datos cifrados (rutina, series, peso, medidas, molestias, hábitos, pasos y calorías) | Recuperarlos si pierdes o cambias de dispositivo | Hasta que desactives la copia o borres tus datos |
| Hash SHA-256 de tu código de recuperación | Encontrar tu copia | Igual que la anterior |
| Hash SHA-256 de un permiso de escritura derivado de tu contraseña | Que solo tú puedas cambiar o borrar la copia | Igual que la anterior |
| Hash de tu IP, con una sal del servidor | Limitar intentos y evitar abusos | 24 horas |

Nadie puede leer la copia sin tu contraseña y tu código, tampoco quien administra el servidor. Contiene datos de salud (art. 9 RGPD), por eso solo viaja cifrada.

- **Base legal:** tu consentimiento explícito al pulsar «Activar y subir la primera copia» (RGPD, arts. 6.1.a y 9.2.a).
- **Retirarlo:** «Desactivar y borrar la copia de la nube» o «Borrar mis datos» la elimina del servidor al momento.

## Avisos (opcional)

Si activas los avisos, la app usa un servidor en Supabase (Unión Europea, París) para enviarte notificaciones con el móvil bloqueado.

| Qué se guarda | Para qué | Cuánto tiempo |
|---|---|---|
| Dirección de avisos de tu navegador y sus claves públicas de cifrado | Poder enviarte avisos | Hasta que desactives los avisos o pasen 60 días sin abrir la app |
| Hash de un token aleatorio de tu dispositivo | Que solo tu dispositivo pueda cambiar sus avisos | Igual que la anterior |
| Hora y tipo de cada aviso pendiente (descanso, entreno, movilidad, resumen) | Enviarlo a su hora | Se borra al enviarse |
| Hash de tu IP, con una sal del servidor | Limitar a 5 altas por hora para evitar abusos | 24 horas |

**No se guardan** tus ejercicios, pesos, repeticiones, rutina, molestias ni medidas. El aviso viaja solo con su tipo y tu iPhone escribe el texto con sus datos locales al recibirlo.

Supabase, como proveedor, puede registrar de forma técnica la IP y la hora de cada petición a la función durante un tiempo limitado según su propia política.

- **Base legal:** tu consentimiento al pulsar «Activar avisos» (RGPD, art. 6.1.a).
- **Retirarlo:** «Desactivar avisos» o «Borrar mis datos» elimina tu suscripción y tus avisos pendientes del servidor al momento.
- **Responsable:** quien publica esta copia de la app. En la versión de 7nachooo, contacto a través del [informe privado de vulnerabilidades o issues del repositorio](https://github.com/7nachooo/entreno/security).

Si publicas tu propia copia con tu propio servidor de avisos, pasas a ser tú el responsable de esos datos.
