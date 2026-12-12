import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEYS = {
  CONTACTO: '@celaya_innova:contacto_ciudadano_v1',
  REPORTES: '@celaya_innova:mis_reportes_v1',
  API_URL: '@celaya_innova:api_base_url_v1',
};

export const EMPTY_CONTACT = {
  nombre: '',
  telefono: '',
  correo: '',
  domicilio: '',
};

/**
 * Carga una dirección personalizada del servidor si fue configurada en el dispositivo.
 * Ignora y limpia cualquier IP local vieja (192.168.x.x, localhost, etc.) para usar producción.
 */
export async function cargarApiBaseUrl() {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEYS.API_URL);
    const limpia = saved ? saved.trim() : '';
    if (!limpia) return null;
    if (
      /(^|\/\/)(192\.168\.|10\.|127\.0\.0\.1|localhost)/i.test(limpia)
    ) {
      await AsyncStorage.removeItem(STORAGE_KEYS.API_URL);
      return null;
    }
    return limpia;
  } catch (error) {
    console.warn('Error cargando URL del servidor:', error);
    return null;
  }
}

/**
 * Guarda o limpia la dirección personalizada del servidor en AsyncStorage.
 */
export async function guardarApiBaseUrl(url) {
  try {
    const limpia = (url || '').trim();
    if (!limpia) {
      await AsyncStorage.removeItem(STORAGE_KEYS.API_URL);
      return null;
    }
    await AsyncStorage.setItem(STORAGE_KEYS.API_URL, limpia);
    return limpia;
  } catch (error) {
    console.warn('Error guardando URL del servidor:', error);
    return url;
  }
}

/**
 * Carga los datos de contacto del ciudadano guardados localmente.
 */
export async function cargarContacto() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CONTACTO);
    if (!raw) return { ...EMPTY_CONTACT };
    const parsed = JSON.parse(raw);
    return {
      nombre: parsed?.nombre || '',
      telefono: parsed?.telefono || '',
      correo: parsed?.correo || '',
      domicilio: parsed?.domicilio || '',
    };
  } catch (error) {
    console.warn('Error cargando contacto de AsyncStorage:', error);
    return { ...EMPTY_CONTACT };
  }
}

/**
 * Persiste los datos de contacto del ciudadano para no volver a solicitarlos.
 */
export async function guardarContacto(contacto) {
  try {
    const clean = {
      nombre: (contacto?.nombre || '').trim(),
      telefono: (contacto?.telefono || '').trim(),
      correo: (contacto?.correo || '').trim(),
      domicilio: (contacto?.domicilio || '').trim(),
    };
    await AsyncStorage.setItem(STORAGE_KEYS.CONTACTO, JSON.stringify(clean));
    return clean;
  } catch (error) {
    console.warn('Error guardando contacto en AsyncStorage:', error);
    return contacto;
  }
}

/**
 * Carga la lista de reportes ciudadanos enviados desde este dispositivo.
 */
export async function cargarReportes() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.REPORTES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn('Error cargando reportes de AsyncStorage:', error);
    return [];
  }
}

/**
 * Agrega un nuevo reporte al inicio del historial local.
 */
export async function guardarReporteLocal(nuevoReporte) {
  try {
    const actuales = await cargarReportes();
    const sinDuplicado = actuales.filter(
      (item) => String(item.folio) !== String(nuevoReporte.folio)
    );
    const actualizados = [nuevoReporte, ...sinDuplicado];
    await AsyncStorage.setItem(
      STORAGE_KEYS.REPORTES,
      JSON.stringify(actualizados)
    );
    return actualizados;
  } catch (error) {
    console.warn('Error guardando reporte en AsyncStorage:', error);
    return [nuevoReporte];
  }
}

/**
 * Actualiza el estatus de un reporte específico guardado en AsyncStorage.
 */
export async function actualizarEstatusReporteLocal(folio, estatusInfo) {
  try {
    const actuales = await cargarReportes();
    const actualizados = actuales.map((item) => {
      if (String(item.folio) !== String(folio)) return item;
      return {
        ...item,
        estatus_codigo: estatusInfo.estatus_codigo ?? item.estatus_codigo,
        estatus_texto: estatusInfo.estatus_texto ?? item.estatus_texto,
        observacion: estatusInfo.observacion ?? item.observacion,
        ultima_actualizacion:
          estatusInfo.fecha_actualizacion || new Date().toISOString(),
      };
    });
    await AsyncStorage.setItem(
      STORAGE_KEYS.REPORTES,
      JSON.stringify(actualizados)
    );
    return actualizados;
  } catch (error) {
    console.warn('Error actualizando estatus en AsyncStorage:', error);
    return null;
  }
}
