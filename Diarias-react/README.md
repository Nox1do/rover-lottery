# Diarias React 0.0.7

Userscript independiente para **Firefox y Tampermonkey**. En Central, carga la fecha de hoy con **Buscar**. Usa el ícono de recarga a la derecha del código de **SALV 11AM** o **SALV 9PM** para llenar **1era**. El botón consulta primero Tini Tiempos y usa Apostemos si hace falta. Un anillo verde gira mientras consulta. Al llenar el resultado, el botón muestra una marca y la casilla se resalta en verde durante dos segundos. Pasa el cursor sobre el ícono, «Llenado» o «Procesada» para ver la fuente en negrita. La fuente se conserva al recargar la misma pestaña si coincide el número. Las filas procesadas sin un origen registrado muestran «Fuente no registrada». La revisión y la publicación se hacen desde Central.

[Instalar Diarias React](https://raw.githubusercontent.com/Nox1do/rover-lottery/salv-llenar-tini-apostemos/Diarias-react/Diarias-React.user.js)

El instalador incluye el código de lectura y edición segura de Central. Funciona por sí solo y carece de token propio. En una misma pestaña puede funcionar junto a Mango React 0.1.11.

```sh
npm ci
npx playwright install firefox
npm run build
npm run check
npm test
```
