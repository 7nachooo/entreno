# Política de seguridad

## Cómo informar de una vulnerabilidad

No abras un issue público. Usa **Security > Report a vulnerability** en este repositorio (aviso privado de GitHub). Incluye:

- qué has encontrado y cómo reproducirlo;
- el impacto que crees que tiene;
- el navegador y el sistema en que lo probaste.

Respondo en un plazo de 7 días. Si se confirma, se corrige, se publica una versión nueva (con la versión de caché del service worker cambiada) y se te reconoce en el cambio si quieres.

## Alcance

Entra en el alcance cualquier fallo que permita:

- ejecutar código en la app (XSS, salto de la CSP);
- que un archivo importado altere el comportamiento de la app más allá de sus datos;
- descifrar una copia cifrada sin la contraseña, o modificarla sin que se detecte;
- enviar datos del usuario fuera del dispositivo.

Fuera del alcance: el acceso físico a un dispositivo desbloqueado y los fallos del propio navegador o de iOS.

## Versiones con soporte

Solo la rama `main`.
