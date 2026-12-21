/** Configuración de la web en un solo lugar (nunca números ni URLs dispersos en componentes). */
export const config = {
  /** Base de la API; vacío = mismo origen (proxy de Vite en desarrollo, mismo dominio en producción). */
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ?? "",
  /** Respaldo si el administrador aún no guardó un WhatsApp en Configuración. */
  fallbackWhatsappNumber: ((import.meta.env.VITE_WHATSAPP_NUMBER as string | undefined) ?? "").replace(/\D/g, "") || null
};
