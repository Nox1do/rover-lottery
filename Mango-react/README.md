# Mango/Rover React · 0.1.13

Versión independiente para **Firefox + Tampermonkey**, en https://central.roversport.net/loteria/resultados/ver. Trabaja únicamente con **PRINCIPAL** y la fecha de hoy en **America/Santo_Domingo**. Conserva el contrato 1.0 del servicio Mango existente; no requiere instalar React ni modifica el Worker.

## Instalación

1. Instalar [Mango-Rover-React.user.js](https://raw.githubusercontent.com/Nox1do/rover-lottery/main/Mango-react/Mango-Rover-React.user.js) en Tampermonkey actualizado.
2. En el menú de Tampermonkey, elegir **Mango React · Configurar token** e introducir el token de entrega Mango existente. Esta instalación tiene almacenamiento propio: no copia automáticamente el token del userscript antiguo.
3. Abrir Central, seleccionar **PRINCIPAL**, seleccionar hoy y pulsar **Buscar**. Cambiar solamente el calendario no verifica la tabla.
4. Mango llena campos disponibles. Revisar y procesar normalmente en Central. **Mango nunca pulsa Procesar, confirma un diálogo ni publica resultados.**

Las actualizaciones utilizan los archivos `.meta.js` y `.user.js` de esta carpeta. El antiguo Mango puede seguir instalado para la pantalla clásica; no coincide con el dominio de Central. Si se usa una copia modificada que también coincide con Central, desactivarla allí para evitar dos automatizaciones.

En **SALV 11AM** y **SALV 9PM**, el ícono de recarga en la columna **Lotería** consulta Tini Tiempos y, si hace falta, Apostemos. El ícono gira durante la consulta y la casilla **1era** se resalta en verde durante dos segundos cuando Central retiene el número. El botón muestra la fuente y funciona sin configurar el token de Mango. Después se revisa y se publica desde Central. Apostemos devuelve el último sorteo, por lo que el respaldo requiere que la fecha y el horario correspondan a la fila.

## Comportamiento

- La fecha y el servidor se verifican para la sesión; las casillas y PROC se comprueban por lotería y operación. Una diferencia de Rhode Island u otra fila ajena no detiene entregas independientes.
- Antes de llenar se comprueban los campos propios y los que los picks o reglas nativas leen/modifican. Un fallo bloquea esa principal y las dependientes relacionadas; un cambio de contexto o token rechazado suspende todo.
- Si React no retiene un llenado, esa principal y sus dependientes quedan suspendidas hasta una nueva carga nativa. No se revierte ni reintenta automáticamente la escritura; las demás filas pueden continuar.

- Azul: Mango está esperando el resultado para los campos vacíos que le corresponden.
- Al ocultar y volver a mostrar filas mediante el filtro, el azul se recupera con los datos ya recibidos, sin nuevas consultas ni llenados. Requiere que la fecha y el servidor sigan verificados; no vuelve en campos con números ni después de recibir un estado que termine la vigilancia.
- Verde durante dos segundos: el llenado quedó retenido por React. Si React reemplaza inputs o el filtro desmonta la fila, se recupera solo el plazo restante con el mismo valor, fila pendiente y contexto verificado. No reinicia el plazo ni repite la entrega. Otra carga nativa, procesado o intervención descarta el indicador. **No significa procesado.**
- Las entradas se agrupan sin pausas fijas entre casillas. Cuando hay dependientes y quedan entradas por escribir, se cede brevemente la cola nativa mediante MessageChannel para detectar cambios React pendientes antes de sobrescribir efectos. Se comprueban reglas y efectos entre entradas, tras el asentamiento y antes de presented. Esto puede permitir un foco nativo intermedio en filas con dependientes; se restaura el foco final del usuario.
- El estado procesado se confirma con fecha/servidor verificados, PROC de la fila y números persistidos recibidos de Central. Si se editaron los campos después de procesar, se confirman los números publicados, no la edición sin guardar.
- Una publicación manual también se reconoce aunque el proveedor oficial todavía no tenga resultado.
- Si Mango dice procesado y Central sigue pendiente, se conserva todo y se muestra la discordancia en diagnóstico. No se resetea el estado compartido.
- Se respetan ediciones, limpiezas y otros scripts. Ante trabajo local o dependencias con valores ajenos se omite el llenado; no se restaura indiscriminadamente un campo vacío. Recargar Central inicia una nueva sesión de edición.
- Si Pick 3 y Pick 4 llegan por separado, puede completar el segundo sin recargar: reconoce los valores que sus propias entradas generaron en las dependientes solo mientras conserven reglas, valores y baseline verificados. Una edición o limpieza manual, incluso restaurada al mismo valor, vuelve a bloquearlos.
- Picks conservan ceros iniciales y actualizan premios mediante los eventos normales de Central. Las reglas nativas siguen calculando dependientes; Mango no procesa las dependientes.
- Filtros y orden no definen identidad. Se exige coincidencia única por nombre/código/alias exacto; filas ocultas o duplicadas se omiten. Los códigos nativos se comparan recortando espacios exteriores de forma consistente; una colisión tras el recorte bloquea los códigos afectados.
- Se suspenden efectos mientras hay diálogos, publicación, carga, servidor distinto, fecha histórica, lectura o permisos insuficientes.
- Un reinicio de configuración suspende las operaciones y conserva la referencia guardada de una tabla ya verificada para proteger las ediciones locales. Requiere Buscar y una respuesta nueva. Esa referencia no permite justificar una edición desconocida, datos guardados diferentes ni otro contexto.
- El Buscar automático se aplaza durante el sondeo rápido: vigilancia o resultados disponibles de filas Mango pendientes, aunque estén ocultas por filtros, y horarios nativos próximos. Así no invalida el contexto ni retira el azul durante esa espera. Fuera de actividad puede refrescar como máximo cada dos minutos, únicamente con contexto verificado y sin trabajo pendiente. Una escritura propia ya procesada y totalmente coincidente en una fila disponible deja de impedir el refresco; las ediciones y dependientes pendientes, incluidas las ocultas, siguen bloqueándolo. Esto permite descubrir loterías que Central agrega diez minutos antes del sorteo. No elimina filtros. El usuario conserva el Buscar manual, que exige verificar nuevamente la carga.

El sondeo Mango utiliza 5 segundos con entregas activas o una fila nativa pendiente entre tres minutos antes y cinco después de su hora; 120 segundos fuera de actividad y 30 segundos tras errores. La hora nativa usa America/Santo_Domingo y solo adelanta lecturas: el servicio sigue autorizando el azul y el llenado. Con sondeo rápido, la caché de filas caduca a los 15 segundos aunque no cambie la revisión global; fuera de actividad se conserva el intervalo de 120 segundos. Las mutaciones de la pantalla no fuerzan consultas ilimitadas. El token y las funciones GM permanecen en el contexto de Tampermonkey; el observador únicamente copia respuestas nativas conocidas y devuelve la misma promesa/respuesta a Central.

## Diagnóstico

Tampermonkey ofrece **Configurar token**, **Pausar/reanudar**, **Diagnóstico** y **Regenerar identificador de PC**. El diagnóstico indica si el observador funciona, fecha verificada, servidor, última consulta y filas coincidentes, sin imprimir el token. El contexto general no certifica todas las filas: `omitidas` identifica si falla el código, PROC, campos relevantes, dependientes o autorización de cada entrega. Si falta contexto o falló Buscar, repetir Buscar después de revisar fecha y servidor. Si faltan reglas/revisiones nativas, Mango omite el llenado y no las configura ni las consulta por su cuenta. Una diferencia local ya no detiene la consulta Mango completa; `token_estado: sin comprobar` no significa por sí solo token rechazado. Se conserva la referencia únicamente de filas/campos previamente verificados al reiniciar la configuración, sin acreditar diferencias desconocidas.

`matched` cuenta coincidencias de identidad. `filas_verificadas` cuenta las filas de Mango que pasaron los controles del último ciclo, sin incluir las que terminaron omitidas o con error; una fila esperando un resultado puede estar verificada sin tener todavía campos para entregar. `incidencias_tabla` muestra hasta 20 incidencias de filas nativas fuera de las coincidencias Mango del ciclo, con su total en `incidencias_tabla_total`. Estas incidencias se clasifican al estabilizar una carga nueva, sin barrer todas las casillas cada segundo ni impedir otras entregas.

`omitidas` enumera las filas que no se pudieron entregar y su motivo en el último ciclo. `conciliaciones` conserva el último intento de reserva de hasta 20 loterías, con fecha, hora, revisión, acción, motivo del servicio y autorización. Una coincidencia de fila no equivale a permiso de llenado. La conciliación es histórica: no acredita que la casilla continúe llena ni que se haya procesado. No se conserva después de recargar o cambiar de fecha.

## Alcance de la verificación

67 pruebas de Node y 83 escenarios en Firefox 153 con React real/contexto aislado, incluidas tabla de 241 filas, fecha/servidor, PROC con edición, picks, dependientes, intervención externa, foco/scroll y contrato de entrega. Cubren recuperación del azul, códigos con espacios y llenado sin frames parciales en tabla completa/filtrada. Cuatro escenarios en una extensión temporal comprueban Xrays/`exportFunction`, aislamiento de GM y cancelación ante una intervención de la página. **Las APIs GM están simuladas; no se ha probado una publicación real.** El usuario confirmó que 0.1.3 ya llena en su Firefox/Tampermonkey, pero informó llenado escalonado; falta confirmar la mejora visual de 0.1.4 en su equipo. Los tiempos de la fixture no acreditan la latencia de su sesión real. La secuencia de picks separados se reprodujo bloqueada con 0.1.5 y aprobada con 0.1.6 en ambos órdenes y mediante el instalador completo. Falta confirmar esa mejora en la sesión real del usuario. En Quinielón PM el usuario confirmó llenado manual: 0.1.5 mejora la observación de las próximas omisiones y no se presenta como corrección acreditada de ese fallo.

La compatibilidad se basa en la pantalla auditada el 27/10/2026; si Central cambia la estructura, se detienen las operaciones que no pueden verificarse. No usa Fiber, propiedades privadas de React ni sustituye los manejadores de publicación.

El backend compartido y los clientes clásicos conservan su comportamiento. Este script no corrige el pendiente del scheduler de dejar de buscar en el proveedor después de un processed manual ni sanea ACK históricos incorrectos.

## Desarrollo

```sh
cd Mango-react
npm ci
npx playwright install firefox
npm run build
npm test
npm run check
```

`src/` contiene observación, contexto, adaptador DOM, API, entrega, polling y estilos separados. `tools/build.mjs` genera el instalador, metadatos e historial de versión reproducibles. No editar el instalador generado directamente. Las pruebas usan solo servidores locales y no llaman los endpoints financieros reales. El ajuste de aislamiento de procesos de Firefox existe solo en el lanzador de pruebas para este entorno.

Referencias: [diseño](docs/superpowers/specs/2026-10-27-mango-react.md), [plan](docs/superpowers/plans/2026-10-27-mango-react.md), [auditoría](docs/compatibilidad.md) y [verificación](docs/verificacion.md).
