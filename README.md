# Aplicación multijugador STOP

STOP es un juego de palabras en español con dos modos. **Solo ruleta** sortea las 27 letras del abecedario en orden aleatorio sin repetirlas. **Jugar en la web** sincroniza la ruleta, las respuestas, las votaciones y las clasificaciones entre quienes comparten sala.

[Jugar a STOP desde el móvil](https://stop-juego.onrender.com)

## Publicar y jugar desde cualquier red

[Publicar STOP en Render](https://render.com/deploy?repo=https://github.com/gonzalofmf-perfil/Stop_Juego)

El repositorio incluye un servicio gratuito de Node.js listo para publicar. Inicia sesión en Render, crea el servicio a partir de este repositorio y comparte la URL HTTPS que aparezca cuando termine el despliegue. Los jugadores pueden conectarse por Wi-Fi o datos móviles desde redes distintas. GitHub guarda el código y Render ejecuta el servidor de las salas. Para actualizar un servicio creado con el botón anterior, usa **Manual Deploy** en Render.

El servicio gratuito puede tardar en responder tras un periodo sin uso. Las salas se guardan en memoria, así que un reinicio o despliegue termina las partidas que estén en curso. Usa una única instancia para que todas las conexiones compartan las salas.

## Jugar desde el navegador del móvil

Abre el enlace de STOP desde Chrome en Android o Safari en iPhone. Puedes crear una partida o entrar con el enlace o el código de la sala directamente en el navegador. Desde un ordenador se muestra un aviso para abrir el enlace en un teléfono.

## Base de palabras

- [Lista de palabras en JSON](data/palabras.json), organizada por categorías y ordenada alfabéticamente en español dentro de cada una.
- [Base de datos SQLite](data/palabras.sqlite), con categoría, inicial y posición alfabética para cada palabra. Por ejemplo, para consultar los lugares con Ñ, usa `SELECT palabra FROM palabras WHERE categoria = 'Lugares' AND inicial = 'Ñ' ORDER BY orden;`.

El diccionario es de consulta. Si editas el JSON, ejecuta `npm run diccionario` con Node.js 22.13 o superior para regenerar la base de datos. El comando comprueba el orden y los duplicados.

## Ejecutar en local

Con Node.js 22 o superior, abre una terminal en esta carpeta y ejecuta:

```sh
npm start
```

Desde un móvil conectado a la misma Wi-Fi, abre la dirección de red que aparece en la terminal. Si Windows pide permitir el acceso a Node.js, permítelo solo en redes privadas de confianza.

Si el puerto 3000 está ocupado, comprueba si STOP ya está abierto en esa dirección. Si lo usa otra aplicación, puedes arrancar STOP en el puerto 3001 desde PowerShell con `$env:PORT = "3001"; npm start` y abrir [http://localhost:3001](http://localhost:3001).

La aplicación usa el puerto indicado en `PORT` o el 3000 si la variable no está definida. Si usas otro alojamiento con proxy, debe admitir conexiones SSE sin almacenar en búfer `/api/events`.

## Cómo se juega

1. Crea una sala y comparte su código de seis cifras. Cada jugador entra con su nombre.
2. En la sala de espera el anfitrión puede quitar participantes, elegir entre 1 y 27 rondas y configurar hasta 12 categorías. El turno de girar pasa al siguiente jugador en cada ronda.
3. Rellena todas las categorías para activar **STOP**. Al pulsarlo, se cierran las respuestas de todos.
4. En cada categoría, marca las palabras que consideres inválidas y pulsa **Siguiente** para confirmar tus votos. El resultado se muestra cuando todos han votado. Una mayoría estricta de votos en contra invalida una palabra. Las respuestas vacías o que empiezan por otra letra también se invalidan.
5. Las respuestas inválidas valen 0 puntos. Las válidas repetidas, incluidas las variantes regulares singular/plural, valen 5. Las válidas únicas valen 10. El anfitrión avanza por los resultados para toda la sala.
6. El podio muestra los tres primeros, con el mismo puesto cuando empatan a puntos. Cada jugador puede volver a la sala para repetir.

Si te desconectas durante la partida, entra con el mismo código, pulsa **Ya estaba jugando** y elige tu nombre. Así conservas tus respuestas, votos y puntos. Si el nombre sigue conectado, cierra la pestaña anterior y actualiza la lista. Si llegas por primera vez, elige **Soy nuevo** y entrarás con cero puntos al comenzar la siguiente ronda. Si ya se juega la última ronda, podrás unirte cuando se vuelva a la sala.

## Pruebas

```sh
npm test
```
