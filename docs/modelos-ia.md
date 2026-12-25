# Modelos de IA: qué se usa y por qué no uno gratuito

Prueba del 2026-12-24 con el código real de la app y datos ficticios: 12 gastos salvadoreños por clasificar, 5 imágenes
(tres tickets, un crédito fiscal y una foto que no es recibo), 4 preguntas al asistente y 1 itinerario.

## Decisión

| Tarea | Modelo |
|---|---|
| Categoría de gasto, tipo de ingreso, suscripciones y recibos | **Gemma 4 26B** (de pago), con Haiku 5.5 de respaldo |
| Asistente MiCartera | **Haiku 5.5** |
| Notas de voz | Gemini 2.5 Flash Lite |
| Itinerario de viaje | Gemini con Google Maps |

El respaldo entra si Gemma está caída o saturada (lo hace OpenRouter), si rechaza la petición o si contesta algo que no es
JSON (lo hace la app). Sin saldo, sin cupo o sin conexión se pasa a Gemini directo. Las llamadas a OpenRouter llevan
`provider.data_collection = 'deny'`: solo proveedores que no guardan ni entrenan con los datos.

**No usar modelos gratuitos con usuarios reales**, por dos motivos comprobados:

1. **Entrenan con los datos.** Con `data_collection: 'deny'`, OpenRouter rechaza Particle 1 y Nemotron 3.5 Super VL
   gratuitos («No endpoints found matching your data policy»). Aquí los datos son finanzas de personas.
2. **No responden de forma estable.** El tope es de 20 llamadas por minuto para toda la cuenta, y 1,000 al día si se han
   comprado 10 créditos o más (50 si no). Además, cada proveedor corta antes por saturación.

El acceso gratuito de **NVIDIA** queda descartado: sus condiciones lo limitan a pruebas internas, prohíben usarlo en
producción y enviarle datos personales. Se quitó el respaldo que apuntaba allí.

## Resultados

| Modelo | Categorías | Recibos (datos correctos) | Asistente | Respuesta | Qué pasó |
|---|---|---|---|---|---|
| **Haiku 5.5** | 12/12 | 21/22 | Bien, con herramientas | 1 a 3 s | Sin fallos |
| Gemini 2.5 Flash Lite | 12/12 | 20/22 | Contestó sin consultar los datos | 1 a 3 s | Sirve para clasificar y leer, no para el asistente |
| Particle 1 (gratis) | 7 de 8 contestadas | 22/22 cuando contestó | Sin medir: no contestó | 2 a 11 s | De 9 a 13 rechazos por saturación en cada ronda |
| Nemotron 3.5 Super VL (gratis) | 11/12 | Ninguno: error 503 | Consultó bien los datos | 1 a 3 s | No aceptó imágenes en ninguna ronda |
| Gemma 4 26B y 31B, GLM 5.3 (gratis) | — | — | — | — | Cupo compartido agotado: 0 respuestas en 172 intentos seguidos, de uno en uno |
| Qwen4 35B (NVIDIA) | 12/12 | Ninguno: error 503 | Consultó bien los datos | hasta 19 s | No permitido en producción |

«Datos correctos» cuenta total, fecha, forma de pago, IVA y número de líneas. El punto que perdió Haiku fue de la app:
rechazaba recibos con líneas sin precio unitario. Ya los acepta.

La muestra es pequeña: sirve para descartar, no para afinar entre modelos parecidos.

## Gemma 4 y GLM 5.3 de pago (2026-12-25)

Misma prueba, con `data_collection: 'deny'`. Todos aceptan esa condición. El costo es el de la batería completa, unas 25
llamadas; GLM 5.3 no lee imágenes, así que la suya no incluye los recibos.

| Modelo | Rondas | Categorías | Recibos | Asistente | Respuesta media | Costo en USD |
|---|---|---|---|---|---|---|
| **Gemma 4 26B** | 3 | 36/36 | 66/66 | Cifras correctas; en 2 de 3 rondas no consultó los viajes antes de contestar | 1 s | 0.0015 a 0.0017 |
| Gemma 4 31B | 2 | 24/24 | 40/44: una lectura inservible | Bien | 1 s | 0.0032 |
| Haiku 5.5 | 1 | 12/12 | 21/22 | Bien | 1.3 s | 0.0057 |
| GLM 5.3 Flash | 1 | 12/12 | 22/22 | Bien | 1.5 s, con casos de 26 s | 0.0064 |
| GLM 5.3 | 1 | 12/12 | No lee imágenes | Bien, con voseo | 1.7 s, con casos de 22 s | 0.0244 |

**Gemma 4 26B es la mejor opción para categorías y recibos:** igual de precisa que Haiku y cerca de un tercio del costo. Para
el asistente conviene seguir con Haiku hasta probar más conversaciones. Los GLM obligan a razonar antes de contestar, y eso
los hace más caros y a ratos lentos.

En las tareas sencillas la app apaga el razonamiento (`reasoning.enabled = false`), como en la prueba. Un modelo que obligue
a razonar, como los GLM 5.3, rechaza la petición y atiende el respaldo.

## Cuánto cuesta Haiku 5.5

Medido en la prueba, en USD:

| Tarea | Por 1,000 usos |
|---|---|
| Sugerir categoría | 0.09 |
| Leer un recibo | 0.32 |
| Itinerario de viaje (solo el texto) | 0.34 |
| Mensaje al asistente | 0.66 en la prueba; cerca de 2 con el contexto de un usuario real |

El itinerario usa hoy Gemini con Google Maps, que tiene su propia tarifa. Con Gemma 4 26B, las categorías y los recibos salen a cerca de un tercio.

El gasto lo mueve el **asistente**, no las tareas sencillas. Para limitarlo sin perder calidad:

- La categoría sale primero del historial del usuario para ese comercio (`usual-category.ts`); la IA solo entra si no hay.
- Cada función tiene un tope diario por persona (`daily-limit.ts`) y el asistente, los recibos y los itinerarios, además, el cupo mensual del plan
  (`plans.ts`).
- La clave de OpenRouter debe ser exclusiva de esta app y tener su propio tope mensual: al llegar, deja de gastar. Ojo:
  entonces la app pasa a Gemini directo si `GEMINI_API_KEY` está puesta. En su nivel gratuito Google usa los datos para
  mejorar sus productos, así que esa clave debe ser de un proyecto con facturación.

## Cambiar de modelo

`OPENROUTER_MODEL_CHAT`, `_FAST`, `_VISION` y `_AUDIO` cambian el modelo de cada tarea sin tocar código. Un modelo `:free`
fallará por el `data_collection: 'deny'`; quitarlo es una decisión de privacidad, no de configuración.

Fuentes: [límites de OpenRouter](https://openrouter.ai/docs/api-reference/limits),
[privacidad de OpenRouter](https://openrouter.ai/docs/features/privacy-and-logging),
[condiciones de prueba de NVIDIA](https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf),
[condiciones de Gemini](https://ai.google.dev/gemini-api/terms).
