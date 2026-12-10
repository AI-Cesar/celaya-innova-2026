import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import SiacStatusBar from '../components/SiacStatusBar';
import { consultarEstatusReporte } from '../services/api';
import { actualizarEstatusReporteLocal } from '../services/storage';
import {
  COLORS,
  PRIORITY_STYLES,
  RADIUS,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../theme/colors';

function formatearFecha(isoString) {
  if (!isoString) return '';
  try {
    let normalizada = String(isoString).trim();
    // Compatibilidad con registros antiguos guardados en SQLite como UTC sin sufijo ("YYYY-MM-DD HH:MM:SS")
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(normalizada)) {
      normalizada = normalizada.replace(' ', 'T') + 'Z';
    }
    const d = new Date(normalizada);
    if (Number.isNaN(d.getTime())) return isoString;

    const opciones = {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Mexico_City',
    };
    try {
      return d.toLocaleDateString('es-MX', opciones);
    } catch {
      const { timeZone, ...sinZona } = opciones;
      return d.toLocaleDateString('es-MX', sinZona);
    }
  } catch {
    return isoString;
  }
}

function formatearUbicacion(ubicacion) {
  if (!ubicacion) return 'Celaya, Gto.';
  const calleNum = [ubicacion.calle, ubicacion.numero]
    .filter((v) => v && String(v).trim() && v !== 'S/N')
    .join(' #');
  const baseCalle = calleNum || ubicacion.calle || '';
  const partes = [baseCalle, ubicacion.colonia].filter(
    (v) => v && String(v).trim()
  );
  return partes.length > 0 ? partes.join(', ') : 'Celaya, Gto.';
}

export default function MisReportesScreen({
  reportes = [],
  onActualizarReportes,
  onIrAReportar,
}) {
  // Buscador manual de folio
  const [folioBusqueda, setFolioBusqueda] = useState('');
  const [buscandoFolio, setBuscandoFolio] = useState(false);
  const [errorBusqueda, setErrorBusqueda] = useState('');
  const [resultadoBusqueda, setResultadoBusqueda] = useState(null);

  // Refresco individual o global
  const [refrescandoFolio, setRefrescandoFolio] = useState(null);
  const [refrescandoTodos, setRefrescandoTodos] = useState(false);

  const handleBuscarFolioManual = async () => {
    const limpio = folioBusqueda.trim();
    if (!limpio) {
      setErrorBusqueda('Escribe un número de folio para consultar su estatus.');
      return;
    }

    Keyboard.dismiss();
    setErrorBusqueda('');
    setBuscandoFolio(true);

    try {
      const res = await consultarEstatusReporte(limpio);
      setResultadoBusqueda(res);

      // Si el folio ya existe en los reportes locales, sincronizar su estatus también
      const existeLocal = reportes.some(
        (r) => String(r.folio) === String(res.folio)
      );
      if (existeLocal) {
        const lista = await actualizarEstatusReporteLocal(res.folio, res);
        if (lista && onActualizarReportes) {
          onActualizarReportes(lista);
        }
      }
    } catch (error) {
      setResultadoBusqueda(null);
      setErrorBusqueda(
        error?.message || 'No fue posible consultar ese folio en este momento.'
      );
    } finally {
      setBuscandoFolio(false);
    }
  };

  const handleRefrescarUno = async (folio) => {
    setRefrescandoFolio(String(folio));
    try {
      const res = await consultarEstatusReporte(folio);
      const lista = await actualizarEstatusReporteLocal(folio, res);
      if (lista && onActualizarReportes) {
        onActualizarReportes(lista);
      }
      if (resultadoBusqueda && String(resultadoBusqueda.folio) === String(folio)) {
        setResultadoBusqueda(res);
      }
    } catch (error) {
      setErrorBusqueda(
        error?.message || `No se pudo actualizar el folio #${folio}.`
      );
    } finally {
      setRefrescandoFolio(null);
    }
  };

  const handleRefrescarTodos = async () => {
    if (reportes.length === 0) return;
    setRefrescandoTodos(true);
    try {
      let listaFinal = reportes;
      for (const item of reportes) {
        if (item.pendiente_sincronizar) continue;
        const res = await consultarEstatusReporte(item.folio);
        const actualizada = await actualizarEstatusReporteLocal(item.folio, res);
        if (actualizada) listaFinal = actualizada;
      }
      if (onActualizarReportes) {
        onActualizarReportes(listaFinal);
      }
    } catch {
      // Mantiene los estatus ya cargados sin interrumpir la vista
    } finally {
      setRefrescandoTodos(false);
    }
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refrescandoTodos}
          onRefresh={handleRefrescarTodos}
          tintColor={COLORS.primary}
          colors={[COLORS.primary]}
        />
      }
    >
      {/* 1. Buscador manual de cualquier folio */}
      <View style={styles.searchCard}>
        <Text style={styles.searchTitle}>Consultar un folio</Text>
        <Text style={styles.searchSub}>
          Ingresa tu número de folio para conocer el avance de tu reporte.
        </Text>

        <View style={styles.searchRow}>
          <View style={styles.searchInputWrap}>
            <Ionicons name="search" size={17} color={COLORS.textMuted} />
            <TextInput
              style={styles.searchInput}
              value={folioBusqueda}
              onChangeText={(text) => {
                setFolioBusqueda(text);
                if (errorBusqueda) setErrorBusqueda('');
              }}
              placeholder="Ingresa número de folio..."
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="search"
              onSubmitEditing={handleBuscarFolioManual}
              autoCorrect={false}
            />
            {folioBusqueda.length > 0 && (
              <TouchableOpacity
                onPress={() => {
                  setFolioBusqueda('');
                  setResultadoBusqueda(null);
                  setErrorBusqueda('');
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={17} color={COLORS.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={[styles.searchBtn, buscandoFolio && styles.btnDisabled]}
            onPress={handleBuscarFolioManual}
            disabled={buscandoFolio}
            activeOpacity={0.85}
          >
            {buscandoFolio ? (
              <ActivityIndicator size="small" color={COLORS.textOnPrimary} />
            ) : (
              <Text style={styles.searchBtnText}>Buscar</Text>
            )}
          </TouchableOpacity>
        </View>

        {!!errorBusqueda && (
          <View style={styles.searchError}>
            <Ionicons name="alert-circle-outline" size={15} color={COLORS.dangerStrong} />
            <Text style={styles.searchErrorText}>{errorBusqueda}</Text>
          </View>
        )}

        {/* Resultado de búsqueda manual */}
        {resultadoBusqueda && (
          <View style={styles.lookupResultCard}>
            <View style={styles.lookupHeader}>
              <View>
                <Text style={styles.lookupKicker}>RESULTADO DE CONSULTA</Text>
                <Text style={styles.lookupFolio}>#{resultadoBusqueda.folio}</Text>
              </View>
              <TouchableOpacity
                style={styles.lookupCloseBtn}
                onPress={() => setResultadoBusqueda(null)}
              >
                <Ionicons name="close" size={16} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            {!!resultadoBusqueda.categoria_legible && (
              <Text style={styles.lookupCategory}>
                {resultadoBusqueda.categoria_legible}
              </Text>
            )}

            <SiacStatusBar
              estatusCodigo={resultadoBusqueda.estatus_codigo}
              observacion={resultadoBusqueda.observacion}
            />
          </View>
        )}
      </View>

      {/* 2. Encabezado de lista de reportes enviados */}
      <View style={styles.listHeaderRow}>
        <View style={styles.listTitleGroup}>
          <Text style={styles.listTitle}>Mis reportes enviados</Text>
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>{reportes.length}</Text>
          </View>
        </View>

        {reportes.length > 0 && (
          <TouchableOpacity
            style={styles.refreshAllBtn}
            onPress={handleRefrescarTodos}
            disabled={refrescandoTodos}
            activeOpacity={0.8}
          >
            {refrescandoTodos ? (
              <ActivityIndicator size={13} color={COLORS.primary} />
            ) : (
              <Ionicons name="refresh-outline" size={15} color={COLORS.primary} />
            )}
            <Text style={styles.refreshAllText}>Actualizar</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 3. Lista vacía o tarjetas de reportes */}
      {reportes.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconCircle}>
            <Ionicons
              name="document-text-outline"
              size={30}
              color={COLORS.primaryDark}
            />
          </View>
          <Text style={styles.emptyTitle}>Sin reportes guardados aún</Text>
          <Text style={styles.emptySub}>
            Aquí aparecerán los reportes que envíes para que puedas consultar su avance en cualquier momento.
          </Text>
          <TouchableOpacity
            style={styles.emptyCtaBtn}
            onPress={onIrAReportar}
            activeOpacity={0.85}
          >
            <Ionicons name="add-circle-outline" size={18} color={COLORS.textOnPrimary} />
            <Text style={styles.emptyCtaText}>Crear un reporte</Text>
          </TouchableOpacity>
        </View>
      ) : (
        reportes.map((item) => {
          const isRefreshing = refrescandoFolio === String(item.folio);
          const prioridadStyle =
            PRIORITY_STYLES[item.prioridad] || PRIORITY_STYLES.Media;

          return (
            <View key={String(item.folio)} style={styles.reportCard}>
              <View style={styles.reportTopRow}>
                {item.fotoUri ? (
                  <Image
                    source={{ uri: item.fotoUri }}
                    style={styles.thumbImage}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={styles.thumbFallback}>
                    <Ionicons
                      name="shield-checkmark-outline"
                      size={24}
                      color={COLORS.primaryDark}
                    />
                  </View>
                )}

                <View style={styles.reportMainInfo}>
                  <View style={styles.folioAndPriorityRow}>
                    <View style={styles.folioChip}>
                      <Text style={styles.folioChipText}>
                        Folio #{item.folio}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.miniPriority,
                        {
                          backgroundColor: prioridadStyle.bg,
                          borderColor: prioridadStyle.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.miniPriorityText,
                          { color: prioridadStyle.text },
                        ]}
                      >
                        {item.prioridad || 'Media'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.reportCategory} numberOfLines={1}>
                    {item.categoria_legible || 'Reporte Ciudadano'}
                  </Text>

                  {!!item.servicio_oficial && (
                    <Text style={styles.reportService} numberOfLines={1}>
                      {item.servicio_oficial}
                    </Text>
                  )}

                  <View style={styles.metaLine}>
                    <Ionicons name="calendar-outline" size={12.5} color={COLORS.textMuted} />
                    <Text style={styles.metaText}>{formatearFecha(item.fecha)}</Text>
                  </View>
                </View>
              </View>

              <View style={styles.locationLine}>
                <Ionicons name="location-outline" size={14} color={COLORS.primary} />
                <Text style={styles.locationText} numberOfLines={2}>
                  {formatearUbicacion(item.ubicacion)}
                </Text>
              </View>

              {/* Línea de tiempo del avance del reporte */}
              <SiacStatusBar
                estatusCodigo={item.estatus_codigo}
                observacion={item.observacion}
              />

              {/* Footer con botón para actualizar estado */}
              <View style={styles.cardFooter}>
                <Text style={styles.updatedAtText}>
                  {item.tiempo_respuesta_dias
                    ? `Atención est.: ${item.tiempo_respuesta_dias}`
                    : 'Seguimiento en línea'}
                </Text>

                <TouchableOpacity
                  style={styles.refreshBtn}
                  onPress={() => handleRefrescarUno(item.folio)}
                  disabled={isRefreshing || refrescandoTodos || item.pendiente_sincronizar}
                  activeOpacity={0.8}
                >
                  {isRefreshing ? (
                    <ActivityIndicator size={13} color={COLORS.primaryDark} />
                  ) : (
                    <Ionicons
                      name="refresh-outline"
                      size={15}
                      color={COLORS.primaryDark}
                    />
                  )}
                  <Text style={styles.refreshBtnText}>
                    {isRefreshing ? 'Consultando...' : 'Actualizar estado'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: 32,
  },
  searchCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.xl,
    ...SHADOWS.card,
  },
  searchTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  searchSub: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 3,
    marginBottom: SPACING.md,
  },
  searchRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm + 2,
    paddingHorizontal: 11,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  searchBtn: {
    backgroundColor: COLORS.primaryDark,
    borderRadius: RADIUS.sm + 2,
    paddingHorizontal: 18,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.72,
  },
  searchBtnText: {
    color: COLORS.textOnPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  searchError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.sm,
  },
  searchErrorText: {
    fontSize: 12.5,
    color: COLORS.dangerStrong,
    flex: 1,
  },
  lookupResultCard: {
    marginTop: SPACING.md,
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.goldLight,
    padding: SPACING.md,
  },
  lookupHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  lookupKicker: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.gold,
    letterSpacing: 0.8,
  },
  lookupFolio: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.primaryDark,
    fontFamily: TYPOGRAPHY.monoFamily,
    marginTop: 2,
  },
  lookupCloseBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  lookupCategory: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  listTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  listTitle: {
    fontSize: 17.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  countPill: {
    backgroundColor: COLORS.primaryTint,
    borderWidth: 1,
    borderColor: '#E5CAD3',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  refreshAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  refreshAllText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 34,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
    ...SHADOWS.card,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  emptyTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  emptySub: {
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: SPACING.lg,
  },
  emptyCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
  },
  emptyCtaText: {
    color: COLORS.textOnPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  reportCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.md + 2,
    ...SHADOWS.card,
  },
  reportTopRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  thumbImage: {
    width: 66,
    height: 66,
    borderRadius: RADIUS.md - 2,
    backgroundColor: COLORS.surfaceAlt,
  },
  thumbFallback: {
    width: 66,
    height: 66,
    borderRadius: RADIUS.md - 2,
    backgroundColor: COLORS.primaryTint,
    borderWidth: 1,
    borderColor: '#E7CFD7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportMainInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  folioAndPriorityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: 4,
  },
  folioChip: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.sm - 2,
  },
  folioChipText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
    fontFamily: TYPOGRAPHY.monoFamily,
  },
  miniPriority: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  miniPriorityText: {
    fontSize: 11,
    fontWeight: '700',
  },
  reportCategory: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  reportService: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  metaText: {
    fontSize: 11.5,
    color: COLORS.textMuted,
  },
  locationLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
    marginTop: SPACING.md,
    backgroundColor: COLORS.background,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  locationText: {
    flex: 1,
    fontSize: 12.5,
    color: COLORS.textPrimary,
    fontWeight: '500',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  updatedAtText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primaryTint,
    borderWidth: 1,
    borderColor: '#E5CAD3',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  refreshBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
});
