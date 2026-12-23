# Diarias React 0.0.8

Userscript independiente para **Firefox y Tampermonkey**. En Central, carga la fecha de hoy con **Buscar**. Usa el ícono de recarga a la derecha del código de **SALV 11AM** o **SALV 9PM** para llenar **1era**. El botón consulta primero Tini Tiempos y usa Apostemos si hace falta. Un anillo verde gira mientras consulta. Al llenar el resultado, el botón muestra una marca y la casilla se resalta en verde durante dos segundos. Pasa el cursor sobre el ícono, «Llenado» o «Procesada» para ver la fuente en negrita. La fuente se conserva al recargar la misma pestaña si coincide el número. Las filas procesadas sin un origen registrado muestran «Fuente no registrada». La revisión y la publicación se hacen desde Central.

[Instalar Diarias React](https://raw.githubusercontent.com/Nox1do/rover-lottery/salv-llenar-tini-apostemos/Diarias-react/Diarias-React.user.js)

El botón también funciona en filas procesadas. Si el número coincide, verás «Coincide». Si difiere, el script actualiza **1era** cuando la fila permite editar y la deja lista para revisar y volver a procesar manualmente en Central.

El instalador incluye el código de lectura y edición segura de Central. Funciona por sí solo y carece de token propio. En una misma pestaña puede funcionar junto a Mango React 0.1.11.

```sh
npm ci
npx playwright install firefox
npm run build
npm run check
npm test
```

## Variante privada de Tennessee

El instalador local de prueba se genera como **Diarias-React-Tennessee-0.0.9-test.9.user.js**. Desactiva cualquier otra versión de Diarias React en Tampermonkey para no tener dos controles SALV. La copia de prueba no se autoactualiza. Para volver, desactívala y vuelve a activar 0.0.8.

En Central pulsa **Buscar** para confirmar fecha y servidor. **Copiar** aparece junto a los códigos de Tennessee Morning, Midday y Evening. Consulta los videos principales del canal oficial en YouTube y la playlist Cash 3 & Cash 4 Drawings en paralelo. Busca la fecha y turno en el título y lee los números en la descripción. Si el mismo video aparece en ambas listas lo consulta una sola vez; si dos videos oficiales muestran números distintos no llena. Usa RSS si ninguna lista aporta un resultado válido. Omite Wild Ball. Prellena Pick 3 y Pick 4; los premios derivados los calcula Central. Tú revisas y pulsas **Procesar** si corresponde. Sin consulta periódica ni sobrescritura de números distintos.


### Fechas anteriores

Cambia la fecha y pulsa **Buscar** en el servidor PRINCIPAL. En histórico, **Verificar** compara los dos Picks que Central devolvió para esa misma fecha con YouTube. Informa **Coincide** o **Resultados distintos** sin escribir, cambiar casillas o procesar. El botón **Copiar** de hoy conserva su comportamiento y sus protecciones.

La prueba test.4 admite Buscar por clic o submit, cargas fetch compatibles y respuestas repetidas; conserva el último resultado válido atribuido a la misma búsqueda, no el primero que llega. Si falta prueba, indica la etapa observada. No certifica XHR u otras rutas no observadas.

En test.5, un clic durante la carga espera esa misma búsqueda y esa misma fila; no se transfiere si cambia el contexto. Solo se certifica PRINCIPAL si el selector nativo que lo nombra expone independientemente un ID (`data-servidor-id` o `data-server-id`) que coincide con la cabecera de la consulta. El número del contador no es el ID. Si el control no expone ese dato, se muestra **Servidor sin confirmar** y no se consulta YouTube. Esta capacidad del selector no está confirmada en Central real; no se debe deducir un ID fijo.
Si React aún enseña la fila anterior, se espera como máximo 1,5 s tras el asentamiento de la respuesta, solo si es la misma fila visible al pulsar Buscar, no fue editada y sus cinco campos siguen intactos. Si no se puede demostrar la transición, aparece **Revisa la fila**.

### Fuente de SALV al recargar (test.6)

En la misma pestaña, el aviso de **SALV 11AM** o **SALV 9PM** vuelve a leer la casilla al pasar el cursor o enfocarlo con el teclado. Si React marca la fila como procesada antes de mostrar **1era**, el aviso indica **Fuente sin confirmar** mientras falta el número para contrastar un registro de esa fecha y sorteo. Una vez que coinciden, muestra **Tini Tiempos** o **Apostemos** en negrita, sin consultar de nuevo la fuente ni procesar la fila. Si no hay un registro coincidente, no atribuye el resultado.


### YouTube en Android (test.7)

Tennessee sigue usando exclusivamente el YouTube oficial: pestaña de videos y playlist en paralelo; si faltan datos, el feed RSS del mismo canal. No consulta ni espera la página web de la lotería. Tras instalar o actualizar, Tampermonkey puede pedir acceso a `m.youtube.com`, que es el dominio al que YouTube redirige en Android.

El lector reconoce el catálogo móvil, comprueba el canal y el video y conserva los ceros iniciales. Si YouTube no responde o el contenido no se puede leer, lo distingue de una búsqueda válida sin el resultado. El botón no procesa la fila.

### Washington D.C. (test.8)

Tras pulsar **Buscar**, usa **Copiar** junto a DC-MD (Midday), DC-EVEN (Evening) o DC-NG (Night). El script consulta los videos de [DC Lottery Draw](https://www.youtube.com/@dclotterydraw2581) y usa el RSS del mismo canal como respaldo. Verifica el canal, la fecha y el turno en inglés. Lee DC3 y DC4, conserva los ceros iniciales y omite DC5. La publicación sigue siendo manual. En fechas anteriores, **Verificar** solo compara los datos guardados con los del canal.

### Resaltado de resultados (test.9)

Al copiar un resultado de Washington D.C. o Tennessee, las cinco casillas se resaltan en verde durante un segundo. Los números quedan en negrita hasta editar la fila o cambiar de contexto. Verificar un histórico no activa el resaltado.
