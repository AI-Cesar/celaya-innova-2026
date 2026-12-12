/**
 * Capa de conexión entre la app móvil Celaya Innova y el backend FastAPI.
 *
 * Conectado al backend real (`backend/app/main.py`):
 *  - POST /api/clasificar
 *  - POST /api/reportes (multipart con foto + GPS + datos del reporte)
 *  - GET  /api/reportes/{folio}/estatus
 *  - GET  /health
 */

export const USE_MOCK = false;
export const DEFAULT_API_BASE_URL = 'https://celaya-innova-2026.onrender.com';
export let API_BASE_URL = DEFAULT_API_BASE_URL;
export const JUMAPA_URL = 'http://ventanillavirtual.jumapacelaya.gob.mx/noagua';

const CLASSIFY_TIMEOUT_MS = 60000;
const REQUEST_TIMEOUT_MS = 60000;
const HEALTH_TIMEOUT_MS = 60000;

const ESTATUS_TEXTO_MAP = {
  1: 'Recibido',
  2: 'En proceso',
  3: 'Terminado',
  4: 'No procede',
};

const OBSERVACION_POR_ESTATUS = {
  1: 'Tu reporte fue recibido y está registrado para atención municipal.',
  2: 'Tu reporte fue asignado a una cuadrilla municipal y se encuentra en atención.',
  3: 'El reporte fue atendido y concluido por el área correspondiente.',
  4: 'El reporte fue marcado como no procedente. Verifica los datos o levanta un nuevo reporte.',
};

export function esIpLocal(url) {
  const texto = String(url || '').trim().toLowerCase();
  if (!texto) return false;
  return (
    /^https?:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?(\/|$)/.test(texto) ||
    /^https?:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?(\/|$)/.test(texto) ||
    /^https?:\/\/127\.0\.0\.1(:\d+)?(\/|$)/.test(texto) ||
    /^https?:\/\/localhost(:\d+)?(\/|$)/.test(texto) ||
    /^192\.168\.\d{1,3}\.\d{1,3}/.test(texto)
  );
}

export function normalizarBaseUrl(valor) {
  const limpio = String(valor || '').trim().replace(/\/+$/, '');
  if (!limpio) return DEFAULT_API_BASE_URL;
  if (/^https?:\/\//i.test(limpio)) return limpio;
  if (limpio.includes(':')) return `http://${limpio}`;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(limpio)) return `http://${limpio}:8000`;
  return `https://${limpio}`;
}

export function getApiBaseUrl() {
  return API_BASE_URL;
}

export function setApiBaseUrl(nuevaUrl) {
  API_BASE_URL = normalizarBaseUrl(nuevaUrl);
  return API_BASE_URL;
}

function inferirMimeType(uri) {
  const lower = (uri || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function extraerMensajeError(rawText, fallback) {
  if (!rawText) return fallback;
  try {
    const parsed = JSON.parse(rawText);
    if (typeof parsed?.detail === 'string' && parsed.detail.trim()) {
      return parsed.detail.trim();
    }
    if (Array.isArray(parsed?.detail) && parsed.detail[0]?.msg) {
      return String(parsed.detail[0].msg);
    }
    if (typeof parsed?.mensaje === 'string' && parsed.mensaje.trim()) {
      return parsed.mensaje.trim();
    }
  } catch {
    // Texto plano
  }
  const limpio = String(rawText).trim();
  return limpio.length > 0 && limpio.length < 220 ? limpio : fallback;
}

function construirArchivoFoto(imagenObj, prefijo = 'reporte_celaya') {
  if (!imagenObj?.uri) return null;
  const mimeType = imagenObj.mimeType || inferirMimeType(imagenObj.uri);
  const ext =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
      ? 'webp'
      : 'jpg';
  const rawName = (imagenObj.fileName || '').replace(/[^a-zA-Z0-9._-]/g, '');
  const name = rawName && rawName.includes('.') ? rawName : `${prefijo}.${ext}`;
  return {
    uri: imagenObj.uri,
    name,
    type: mimeType,
  };
}

/**
 * Envío multipart/form-data usando XMLHttpRequest nativo de React Native.
 * Evita el error "Network request failed" que ocurre en Android/Expo Go al combinar
 * `fetch` + `AbortController` con archivos en `FormData`.
 */
function enviarFormData(url, formData, timeoutMs = REQUEST_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Accept', 'application/json');

    xhr.onload = () => {
      const responseText = xhr.responseText || '';
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        text: async () => responseText,
        json: async () => JSON.parse(responseText || '{}'),
      });
    };

    xhr.ontimeout = () => {
      reject(
        new Error(
          'El servidor tardó demasiado en responder. Verifica tu conexión a internet e intenta de nuevo.'
        )
      );
    };

    xhr.onerror = (e) => {
      console.warn('Error XHR enviando FormData a', url, e);
      reject(
        new Error(
          'No se pudo enviar la información al servidor. Verifica tu conexión a internet e intenta de nuevo.'
        )
      );
    };

    try {
      xhr.send(formData);
    } catch (err) {
      console.warn('Excepción en xhr.send:', err);
      reject(
        new Error(
          'Ocurrió un problema al preparar el envío. Intenta nuevamente.'
        )
      );
    }
  });
}

async function fetchConTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(
        'El servidor tardó demasiado en responder. Verifica tu conexión a internet e intenta de nuevo.'
      );
    }
    throw new Error(
      'No pudimos conectar con el servidor. Verifica tu conexión a internet e intenta de nuevo.'
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET /health
 * Verifica que el backend esté accesible en la red actual.
 */
export async function verificarConexionServidor(urlObjetivo) {
  const base = normalizarBaseUrl(urlObjetivo || API_BASE_URL);
  const response = await fetchConTimeout(
    `${base}/health`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    HEALTH_TIMEOUT_MS
  );
  if (!response.ok) {
    throw new Error(`El servidor respondió con código HTTP ${response.status}.`);
  }
  return response.json();
}

/**
 * POST /api/clasificar
 * Envía texto opcional y/o fotografía (`foto`) al clasificador real del backend.
 */
export async function clasificarReporte({ texto = '', imagen = null }) {
  const textoLimpio = (texto || '').trim();
  if (!textoLimpio && !imagen?.uri) {
    throw new Error('Agrega una fotografía o describe brevemente el problema.');
  }

  const formData = new FormData();
  formData.append('texto', textoLimpio);

  const archivo = construirArchivoFoto(imagen, 'reporte_celaya');
  if (archivo) {
    formData.append('foto', archivo);
  }

  const response = await enviarFormData(
    `${API_BASE_URL}/api/clasificar`,
    formData,
    CLASSIFY_TIMEOUT_MS
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      extraerMensajeError(
        errText,
        'No se pudo revisar tu reporte en este momento. Intenta de nuevo.'
      )
    );
  }

  return response.json();
}

/**
 * POST /api/reportes
 * Registra el reporte mediante multipart/form-data (guardando foto + GPS en BD y
 * registrando en el servicio municipal) y devuelve el folio generado (`Column1`).
 */
export async function enviarReporte(payload) {
  const formData = new FormData();
  formData.append('clave_servicio', String(payload.claveServicio));
  formData.append('texto', String(payload.peticion || 'REPORTE CIUDADANO'));

  if (payload.categoria_legible) {
    formData.append('categoria', String(payload.categoria_legible));
  }
  if (payload.servicio_oficial) {
    formData.append('servicio', String(payload.servicio_oficial));
  }
  if (payload.prioridad) {
    formData.append('prioridad', String(payload.prioridad));
  }
  if (payload.claveColonia != null) {
    formData.append('clave_colonia', String(payload.claveColonia));
  }
  if (payload.colonia) {
    formData.append('colonia', String(payload.colonia));
  }
  if (payload.calle) {
    formData.append('calle', String(payload.calle));
  }
  if (payload.numero) {
    formData.append('numero', String(payload.numero));
  }
  if (payload.entrecalle1) {
    formData.append('entrecalle1', String(payload.entrecalle1));
  }
  if (payload.entrecalle2) {
    formData.append('entrecalle2', String(payload.entrecalle2));
  }
  if (payload.nombreSolicitante) {
    formData.append('nombre', String(payload.nombreSolicitante));
  }
  if (payload.domicilioSolicitante) {
    formData.append('domicilio', String(payload.domicilioSolicitante));
  }
  if (payload.telefono) {
    formData.append('telefono', String(payload.telefono));
  }
  if (payload.mail) {
    formData.append('mail', String(payload.mail));
  }
  if (payload.latitud != null && payload.longitud != null) {
    formData.append('lat', String(payload.latitud));
    formData.append('lon', String(payload.longitud));
  }

  const imagenObj = payload.imagen || (payload.fotoUri ? { uri: payload.fotoUri } : null);
  const archivo = construirArchivoFoto(imagenObj, 'evidencia_celaya');
  if (archivo) {
    formData.append('foto', archivo);
  }

  const response = await enviarFormData(
    `${API_BASE_URL}/api/reportes`,
    formData,
    REQUEST_TIMEOUT_MS
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      extraerMensajeError(
        errText,
        'No se pudo enviar tu reporte en este momento. Verifica la dirección e intenta de nuevo.'
      )
    );
  }

  const data = await response.json();

  if (data.registrado === false && data.redirigir_a) {
    throw new Error(
      data.mensaje ||
        'Este tipo de reporte se atiende directamente en la Ventanilla Virtual de JUMAPA.'
    );
  }

  const folioRaw = data.Column1 ?? data.folio_siac ?? data.folio ?? null;
  const folioOficial = folioRaw != null ? String(folioRaw).trim() : '';

  if (!folioOficial) {
    if (data.sync_status === 'PENDIENTE_SINCRONIZAR' && data.reporte?.id) {
      return {
        ...data,
        Column1: null,
        folio: `PEND-${data.reporte.id}`,
        pendiente_sincronizar: true,
        estatus_codigo: 1,
        estatus_texto: ESTATUS_TEXTO_MAP[1],
        fecha_registro: data.fecha_registro || new Date().toISOString(),
        mensaje:
          'Tu reporte quedó guardado y se sincronizará automáticamente en cuanto se restablezca el servicio municipal.',
      };
    }
    throw new Error('No recibimos el número de folio de confirmación. Intenta de nuevo.');
  }

  const codigo = normalizarCodigoEstatus(data);

  return {
    ...data,
    Column1: folioOficial,
    folio: folioOficial,
    pendiente_sincronizar: false,
    estatus_codigo: codigo,
    estatus_texto: ESTATUS_TEXTO_MAP[codigo] || 'Recibido',
    fecha_registro: data.fecha_registro || new Date().toISOString(),
    mensaje: OBSERVACION_POR_ESTATUS[codigo],
  };
}

/**
 * GET /api/reportes/{folio}/estatus
 * Consulta el estado en vivo del reporte mediante su folio (`Column1`).
 */
export async function consultarEstatusReporte(folio) {
  const folioLimpio = String(folio || '').replace(/[^0-9]/g, '').trim();
  if (!folioLimpio) {
    throw new Error('Ingresa un número de folio válido.');
  }

  const response = await fetchConTimeout(
    `${API_BASE_URL}/api/reportes/${encodeURIComponent(folioLimpio)}/estatus`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }
  );

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(
        `No encontramos el folio #${folioLimpio}. Verifica el número e intenta de nuevo.`
      );
    }
    const errText = await response.text().catch(() => '');
    throw new Error(
      extraerMensajeError(
        errText,
        'No se pudo consultar el estado de este reporte en este momento.'
      )
    );
  }

  const data = await response.json();
  const codigo = normalizarCodigoEstatus(data);
  const obsLimpia = String(data.observacion ?? data.observaciones ?? '').trim();

  return {
    ...data,
    Column1: String(data.Column1 ?? data.folio ?? folioLimpio),
    folio: String(data.folio ?? data.Column1 ?? folioLimpio),
    estatus_codigo: codigo,
    estatus_texto: ESTATUS_TEXTO_MAP[codigo] || 'Recibido',
    observacion: obsLimpia || OBSERVACION_POR_ESTATUS[codigo],
    fecha_actualizacion: data.fecha_actualizacion || new Date().toISOString(),
  };
}

function normalizarCodigoEstatus(data) {
  const crudo = data.estatus_codigo ?? data.codigo ?? data.estatus ?? 1;
  const num = Number(crudo);
  if ([1, 2, 3, 4].includes(num)) return num;

  const texto = String(data.estatus_texto || data.estatusTexto || data.estado || crudo).toUpperCase();
  if (texto.includes('PROCESO')) return 2;
  if (texto.includes('TERMINADO') || texto.includes('RESUELTO')) return 3;
  if (texto.includes('NO PROCEDE')) return 4;
  return 1;
}
