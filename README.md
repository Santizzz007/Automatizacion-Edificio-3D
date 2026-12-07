# Edificio inteligente 3D · Automatización

Aplicación web para automatizar un edificio, con una escena **3D hecha solo con CSS** (`transform-style: preserve-3d`, sin WebGL ni librerías). La lógica de control, la simulación y la cámara usan JavaScript puro.

## Automatizaciones

| Rubro | Qué se puede probar |
|---|---|
| Control de estacionamiento (10 %) | Lazo inductivo de entrada y salida, semáforo, pluma, sensor por cajón (LED verde/rojo), letrero «LIBRES / LLENO», llenar y vaciar |
| Acceso con puerta corrediza (10 %) | Sensor de presencia, modos Auto / Abierta / Bloqueada, reapertura por obstáculo en el umbral |
| Control de elevador (10 %) | Control selectivo-colectivo, botones de cabina, llamadas de piso, abrir/cerrar puertas, paro de emergencia, pasajeros |
| Monitoreo de servicios (10 %) | Iluminación por presencia, clima con consigna, agua por piso, tanque y bomba por nivel, potencia (kW), energía (kWh), agua (L), gráfica y bitácora exportable a CSV |

El botón **«Simular uso de todo el edificio»** combina todo: llegan autos y peatones, se llena el estacionamiento (y se rechaza un auto), las personas entran por la puerta corrediza, usan el elevador, encienden luces y clima, usan los lavabos, y al final regresan a sus autos y salen.

## Vista 3D

- El edificio está **cortado** para ver el interior: elevador panorámico, oficinas, clima, sanitarios y tubería de agua.
- **Arrastrar** = girar (también hasta la vista desde arriba) · **rueda / pellizco** = zoom · **clic derecho o Shift** = mover · **doble clic** = vista inicial.
- Vistas: Isométrica, Edificio, Estacionamiento, Superior y Frente.
- Opciones: giro automático, separar pisos, rayos X, fachada de vidrio y etiquetas.

## Estructura

```
index.html
css/styles.css
js/motor3d.js          mini motor 3D con CSS + cámara orbital
js/edificio.js         construcción de la escena
js/automatizacion.js   lógica de control, simulación y monitoreo
.nojekyll
```

## Publicar en GitHub Pages

Sube el contenido de esta carpeta a la raíz de un repositorio público y activa **Settings → Pages → Deploy from a branch → main / (root)**.
