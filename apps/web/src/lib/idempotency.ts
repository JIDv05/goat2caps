import { useRef } from "react";

/**
 * Una clave por intento de operación (adaptado de Betech): si el usuario pulsa dos veces o la red
 * reintenta, el servidor recibe la misma clave y no repite la operación. Tras un éxito se renueva.
 */
export function useIdempotencyKey() {
  const key = useRef(crypto.randomUUID());
  return {
    current: () => key.current,
    renew: () => { key.current = crypto.randomUUID(); }
  };
}
