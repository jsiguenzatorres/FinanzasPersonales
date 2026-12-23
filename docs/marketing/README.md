# NovaCashtera · materiales de marketing

- `video/`: video de lanzamiento (32 s, vertical 1080×1920).
- `redes/`: 3 publicaciones (1080×1350).
- `stickers/`: 6 stickers (512×512).
- `logos/`: logo en sus variantes, símbolo, favicon e ícono de app.

La presentación, el afiche, la infografía y la vista de la ficha web no están aquí: viven en la cuenta de Claude de Juan.

Antes de publicar: probar en la app lo que se anuncia y confirmar qué es gratis.
Los niveles que muestra el video todavía no tienen pantalla en la app.
La app ya muestra el nombre NovaCashtera (menú, login, landing, metadatos, correos); `FlowFinance` sobrevive solo como
nombre interno de paquetes, repositorio y contenedor.

Los logos de la app (`apps/web/public/brand`) y la imagen para compartir en redes se generan desde `logos/` con
`node apps/web/scripts/generate-brand-assets.mjs`. Para cambiar un logo, edita aquí y vuelve a correr ese script.
