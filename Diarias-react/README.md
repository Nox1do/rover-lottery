# Diarias React 0.0.1

Userscript independiente para **Firefox y Tampermonkey**. En Central, carga la fecha de hoy con **Buscar**. Usa el ícono de recarga en la columna **Lotería** para llenar **1era** de **SALV 11AM** o **SALV 9PM**. El botón consulta primero Tini Tiempos y usa Apostemos si hace falta. El ícono gira mientras consulta y la casilla se resalta en verde por dos segundos cuando Central retiene el resultado. La revisión y la publicación se hacen desde Central.

[Instalar Diarias React](https://raw.githubusercontent.com/Nox1do/rover-lottery/salv-llenar-tini-apostemos/Diarias-react/Diarias-React.user.js)

El instalador incluye el código de lectura y edición segura de Central. Funciona por sí solo y carece de token propio. En una misma pestaña puede funcionar junto a Mango React 0.1.11.

```sh
npm ci
npx playwright install firefox
npm run build
npm run check
npm test
```
