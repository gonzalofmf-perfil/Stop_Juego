# Stop_Juego

STOP es un juego de palabras en español con dos modos. **Solo ruleta** sortea las 27 letras del abecedario en orden aleatorio sin repetirlas. **Jugar desde el móvil** sincroniza la ruleta, las respuestas, las votaciones y las clasificaciones entre quienes comparten sala.

## Ejecutar

Con Node.js 22 o superior, abre una terminal en esta carpeta y ejecuta:

```sh
npm start
```

Abre [http://localhost:3000](http://localhost:3000) en el ordenador. El botón **Copiar enlace** usa la IPv4 de la red del ordenador al compartir desde `localhost`. Los móviles deben estar conectados a la misma Wi-Fi y el servidor debe seguir abierto. También puedes abrir la dirección de red que aparece en la terminal y entrar con el código de la sala. Si Windows pide permitir el acceso a Node.js, permítelo solo en redes privadas de confianza.

Si el puerto 3000 está ocupado, comprueba si STOP ya está abierto en esa dirección. Si lo usa otra aplicación, puedes arrancar STOP en el puerto 3001 desde PowerShell con `$env:PORT = "3001"; npm start` y abrir [http://localhost:3001](http://localhost:3001).

Para jugar desde redes distintas, ejecuta `npm start` en un servidor Node.js accesible por HTTPS y comparte su URL. La aplicación usa el puerto indicado en `PORT` o el 3000 si la variable no está definida. Si hay un proxy, debe admitir conexiones SSE sin almacenar en búfer `/api/events`. Mantén una única instancia para que todas las conexiones compartan las salas. Las partidas se guardan en memoria y se pierden al reiniciar el servidor.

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
