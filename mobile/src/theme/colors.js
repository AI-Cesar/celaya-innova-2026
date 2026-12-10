import { Platform } from 'react-native';

/**
 * Paleta Oficial PANTONE — Gobierno Municipal de Celaya 2024–2027
 * Extraída directamente de:
 *  - https://td.celaya.biz:8018/hackathon2026/assets/css/styles.css
 *  - https://td.celaya.biz:8018/hackathon2026/assets/img/logo-celaya.svg
 *  - docs/Manual_SIAC_API.pdf
 */
export const PANTONE = {
  // Institucionales principales (CSS :root oficial)
  guindaPrincipal: '#9B2247',      // PANTONE 7420 C (156, 35, 72)
  vinoProfundo: '#611232',         // PANTONE 7421 C (98, 19, 51)
  vinoOscuro: '#480C24',           // --gov-crimson-dark
  doradoOcre: '#A57F2C',           // PANTONE 1255 C (166, 128, 45)
  champagneOroClaro: '#E6D194',    // PANTONE 7402 C (231, 210, 149)
  verdeInstitucional: '#1E5B4F',   // PANTONE 626 C (30, 91, 79)
  verdeBosque: '#002F2A',          // PANTONE 627 C (0, 47, 42)
  negroNeutro: '#161A1D',          // PANTONE Neutral Black C (23, 27, 30)
  grisFrio: '#98989A',             // PANTONE Cool Gray 7 C (152, 152, 154)

  // Colores exactos del logotipo oficial (logo-celaya.svg)
  logoGuinda: '#A02241',
  logoDorado: '#C69D57',
  logoVerdeOlivo: '#007435',

  // Acentos del Manual_SIAC_API.pdf
  pdfVino: '#6B1836',
  pdfDorado: '#B88D3D',
  pdfGuindaSuave: '#F7F1F3',
  pdfDoradoSuave: '#FFF5E9',
};

/**
 * Tokens semánticos de la interfaz móvil (minimalista, alto contraste, sin estética neón)
 */
export const COLORS = {
  // Identidad de marca
  primary: PANTONE.guindaPrincipal,       // #9B2247 — Acciones principales
  primaryDark: PANTONE.vinoProfundo,      // #611232 — Encabezado institucional y estados activos
  primaryDeep: PANTONE.vinoOscuro,        // #480C24 — Presionado / énfasis profundo
  primarySoft: '#FDF4F6',                 // Fondo sutil guinda (CSS oficial)
  primaryTint: PANTONE.pdfGuindaSuave,    // #F7F1F3 — Tarjeta destacada suave (Manual SIAC)

  // Acentos dorados
  gold: PANTONE.doradoOcre,               // #A57F2C — Acentos, badges medios, divisores
  goldLight: PANTONE.champagneOroClaro,   // #E6D194 — Bordes finos sobre guinda/vino
  goldSoft: PANTONE.pdfDoradoSuave,       // #FFF5E9 — Avisos especiales (JUMAPA / alertas)

  // Verde institucional (éxito / GPS / terminado)
  success: PANTONE.verdeInstitucional,    // #1E5B4F
  successDark: PANTONE.verdeBosque,       // #002F2A
  successSoft: '#EAF3F0',

  // Alerta / error / no procede
  danger: '#9B2247',
  dangerStrong: '#B42318',
  dangerSoft: '#FEF2F2',
  warning: PANTONE.doradoOcre,
  warningSoft: '#FFF7E8',

  // Superficies y fondos cálidos oficiales
  background: '#FAF7F0',                  // --bg-cream (inspirado en Pantone 7402 C)
  surface: '#FFFFFF',                     // --bg-surface (tarjetas limpias)
  surfaceAlt: '#F5F2EB',                  // Superficie secundaria cálida
  border: '#E6E1D5',                      // --border-light (bordes sutiles)
  borderStrong: '#D5CEC0',

  // Tipografía de alto contraste
  textPrimary: PANTONE.negroNeutro,       // #161A1D
  textSecondary: '#57585A',               // --text-muted
  textMuted: PANTONE.grisFrio,            // #98989A
  textOnPrimary: '#FFFFFF',
  textOnDarkMuted: 'rgba(255, 255, 255, 0.82)',

  // Overlay de modales
  backdrop: 'rgba(22, 26, 29, 0.56)',
};

/**
 * Tipografía de referencia del portal oficial:
 *   - Sans: 'Plus Jakarta Sans'
 *   - Display: 'Space Grotesk'
 *   - Mono (folios): 'JetBrains Mono'
 * En Expo Go sin fuentes custom descargadas se usan fuentes nativas de sistema de alta legibilidad.
 */
export const TYPOGRAPHY = {
  referenceFonts: {
    sans: 'Plus Jakarta Sans',
    display: 'Space Grotesk',
    mono: 'JetBrains Mono',
  },
  monoFamily: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }),
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
};

export const RADIUS = {
  sm: 8,
  md: 14,
  lg: 18,
  pill: 999,
};

export const SHADOWS = {
  card: Platform.select({
    ios: {
      shadowColor: '#161A1D',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
    },
    android: {
      elevation: 2,
    },
    default: {},
  }),
  floating: Platform.select({
    ios: {
      shadowColor: '#611232',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.16,
      shadowRadius: 14,
    },
    android: {
      elevation: 5,
    },
    default: {},
  }),
};

/**
 * Estilos visuales para la prioridad devuelta por clasificador.py ("Alta" | "Media" | "Baja")
 */
export const PRIORITY_STYLES = {
  Alta: {
    bg: '#FCECEE',
    border: '#E9B4C0',
    text: '#881337',
    dot: '#9B2247',
    label: 'Prioridad Alta',
  },
  Media: {
    bg: '#FFF6E5',
    border: '#E6D194',
    text: '#7A5B18',
    dot: '#A57F2C',
    label: 'Prioridad Media',
  },
  Baja: {
    bg: '#EAF3F0',
    border: '#B8D8CE',
    text: '#1E5B4F',
    dot: '#1E5B4F',
    label: 'Prioridad Baja',
  },
};

/**
 * Los 4 estatus oficiales del SIAC (Manual_SIAC_API.pdf, pág. 5)
 */
export const SIAC_STATUSES = {
  1: {
    codigo: 1,
    nombre: 'Recibido',
    labelOficial: 'NUEVO',
    color: PANTONE.guindaPrincipal,
    bg: '#FDF4F6',
    border: '#E7B9C6',
    icon: 'document-text-outline',
  },
  2: {
    codigo: 2,
    nombre: 'En proceso',
    labelOficial: 'EN PROCESO',
    color: PANTONE.doradoOcre,
    bg: '#FFF6E5',
    border: '#E6D194',
    icon: 'construct-outline',
  },
  3: {
    codigo: 3,
    nombre: 'Terminado',
    labelOficial: 'TERMINADO',
    color: PANTONE.verdeInstitucional,
    bg: '#EAF3F0',
    border: '#B5D7CD',
    icon: 'checkmark-circle-outline',
  },
  4: {
    codigo: 4,
    nombre: 'No procede',
    labelOficial: 'NO PROCEDE',
    color: '#6B2C3E',
    bg: '#F4ECEE',
    border: '#D7BEC5',
    icon: 'close-circle-outline',
  },
};

export default COLORS;
