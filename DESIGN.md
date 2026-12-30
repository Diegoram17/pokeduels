# Poke-duels — Sistema visual

> La implementación vigente es `frontend/src/assets/pokeduels-design-system.css` (tokens `--pd-*`, clases `.pd-*` y las de cada pantalla). Este documento explica las decisiones; si hay diferencia, manda el CSS.

## Idea central: el tipo es el color
La interfaz es noche plana y casi neutra. El color lo ponen los Pokémon: cada ficha de Pokémon y cada mitad de la arena se pinta con el color de su tipo. Los controles del duelo (ataques y ficha de estado) son azul noche y no cambian con el Pokémon. Un elemento con `data-type="fire"` recibe `--t` (color del tipo) y `--on-t` (texto legible encima).

La segunda constante es una sola diagonal, repetida en botones, fichas, plano de fondo y división de la arena.

## Color
- **Rojo (`--pd-red`):** la acción principal de la pantalla, y lo que está en peligro.
- **Amarillo (`--pd-yellow`):** marca, selección, foco y marcador (contadores, código de sala, campeón).
- **Azul noche (`--pd-bg-*`):** estructura, de la página (`void`) al control elevado (`raised`).
- **Tipos (`--pd-type-*`):** solo para Pokémon, la arena y el impacto de sus ataques.
- Los planos son lisos. Los degradados existen únicamente con corte duro, para dibujar la diagonal.

## Tipografía
Una sola familia, Archivo, y el eje de ancho separa los papeles:
- **Títulos:** 900 cursiva, expandida (118 %), mayúsculas.
- **Texto:** 400–700, ancho normal.
- **Etiquetas de tipo y estado:** 800, condensada (88 %).
- **Cifras que cambian** (PS, PP, reloj): `tabular-nums`, para que no bailen.

## Logo
Amarillo liso. En el inicio lleva contorno azul noche (`paint-order: stroke fill`) y una única caída sólida. En la barra superior va sin contorno.

## Pantallas
- **Inicio:** dos Pokémon enfrentados sobre el color de su tipo. Se pueden tocar (suena su grito) y cambiar de duelo.
- **Equipo:** fichas por tipo; el equipo elegido está siempre a la vista (columna en escritorio, franja inferior en móvil).
- **Duelo:** puesta en escena clásica. Rival arriba a la derecha con su ficha a los pies; propio abajo a la izquierda con su ficha sobre la cabeza. Cada ficha lleva la cara de su entrenador. La arena son planos con corte duro en el color del tipo: gradas, barrera, piso en tres franjas y plataformas. Caja de texto, cuatro ataques, cambio.
- **Podio:** orden 2-1-3-4 en escritorio, lista por puesto en móvil. Sin partículas.

## Componentes
- **Botón (`.pd-btn`):** placa inclinada dibujada en `::before`, para que el texto quede recto y el foco no se recorte. El primario tiene labio inferior y se hunde al pulsar.
- **Ficha (`.mon-tile`):** ilustración sobre `--t`, pie oscuro teñido del mismo tipo. Seleccionada = anillo amarillo.
- **Panel (`.pd-card`):** plano, sin borde.

## Movimiento
Solo se mueve lo que responde a algo: entrada de un Pokémon, embestida, golpe, daño, cuenta atrás en los últimos 3 s. Nada flota ni brilla en bucle. `prefers-reduced-motion` anula duraciones y repeticiones.

## Sonido
Gritos de los Pokémon al elegirlos y al salir a combate. Siempre hay un botón de silencio y la preferencia se recuerda.

## Reglas
- Radios de 4–6 px. Nunca pastillas.
- Contraste de texto ≥ 4,5:1 y objetivos táctiles de ~44 px.
- Nada de emoji como icono: `<Icon>` usa Material Symbols, y cada nombre nuevo se añade a `icon_names` en `frontend/index.html`.
- El estado nunca depende solo del color: lleva texto o icono.
