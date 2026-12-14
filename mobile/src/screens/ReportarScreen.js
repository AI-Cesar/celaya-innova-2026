import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import ConfirmacionModal from '../components/ConfirmacionModal';
import { clasificarReporte } from '../services/api';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../theme/colors';

const MAX_TEXT_CHARS = 1000;

export default function ReportarScreen({
  contactoGuardado,
  onReporteCreado,
}) {
  // Evidencia
  const [imagen, setImagen] = useState(null);
  const [descripcion, setDescripcion] = useState('');

  // Ubicación GPS + editable
  const [gpsEstado, setGpsEstado] = useState('buscando'); // 'buscando' | 'listo' | 'denegado' | 'error'
  const [coords, setCoords] = useState(null);
  const [calle, setCalle] = useState('');
  const [numero, setNumero] = useState('');
  const [colonia, setColonia] = useState('');
  const [entrecalle1, setEntrecalle1] = useState('');
  const [entrecalle2, setEntrecalle2] = useState('');

  // Clasificación IA
  const [analizando, setAnalizando] = useState(false);
  const [errorForm, setErrorForm] = useState('');
  const [resultadoIA, setResultadoIA] = useState(null);
  const [modalVisible, setModalVisible] = useState(false);

  // Refs para desplazar suavemente al campo enfocado arriba del teclado
  const scrollViewRef = useRef(null);
  const sectionOffsetsRef = useRef({ descripcion: 0, ubicacion: 0 });
  const ubicacionRowOffsetsRef = useRef({ calleRow: 0, coloniaRow: 0, entrecallesRow: 0 });

  const scrollToField = useCallback((targetY) => {
    setTimeout(() => {
      scrollViewRef.current?.scrollTo({
        y: Math.max(0, targetY - 20),
        animated: true,
      });
    }, 140);
  }, []);

  const obtenerUbicacionActual = useCallback(async ({ mostrarAlerta = false } = {}) => {
    setGpsEstado('buscando');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setGpsEstado('denegado');
        if (mostrarAlerta) {
          Alert.alert(
            'Permiso de ubicación',
            'Puedes ingresar manualmente la calle y colonia, o activar el permiso de ubicación en la configuración de tu teléfono.'
          );
        }
        return;
      }

      const posicion = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const { latitude, longitude } = posicion.coords;
      setCoords({ latitud: latitude, longitud: longitude });

      try {
        const resultados = await Location.reverseGeocodeAsync({
          latitude,
          longitude,
        });

        if (resultados && resultados.length > 0) {
          const dir = resultados[0];
          const calleDetectada = dir.street || dir.name || '';
          const numeroDetectado = dir.streetNumber || '';
          const coloniaDetectada =
            dir.district || dir.subregion || dir.neighborhood || '';

          if (calleDetectada) setCalle(calleDetectada);
          if (numeroDetectado) setNumero(numeroDetectado);
          if (coloniaDetectada) setColonia(coloniaDetectada);
        }
      } catch {
        // Si falla la geocodificación inversa, mantenemos coordenadas GPS y edición manual
      }

      setGpsEstado('listo');
    } catch {
      setGpsEstado('error');
    }
  }, []);

  useEffect(() => {
    obtenerUbicacionActual({ mostrarAlerta: false });
  }, [obtenerUbicacionActual]);

  const seleccionarDesdeCamara = async () => {
    setErrorForm('');
    try {
      const permiso = await ImagePicker.requestCameraPermissionsAsync();
      if (!permiso.granted) {
        Alert.alert(
          'Permiso de cámara requerido',
          'Activa el permiso de cámara para tomar una fotografía del problema.'
        );
        return;
      }

      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.78,
      });

      if (!res.canceled && res.assets && res.assets.length > 0) {
        setImagen(res.assets[0]);
      }
    } catch {
      Alert.alert(
        'No se pudo abrir la cámara',
        'Si estás en un emulador sin cámara, selecciona una foto desde la galería.'
      );
    }
  };

  const seleccionarDesdeGaleria = async () => {
    setErrorForm('');
    try {
      const permiso = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permiso.granted) {
        Alert.alert(
          'Permiso de galería requerido',
          'Activa el acceso a tus fotos para adjuntar evidencia.'
        );
        return;
      }

      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.78,
      });

      if (!res.canceled && res.assets && res.assets.length > 0) {
        setImagen(res.assets[0]);
      }
    } catch {
      Alert.alert('Error', 'No pudimos abrir la galería de imágenes.');
    }
  };

  const handleAnalizarConIA = async () => {
    const textoLimpio = descripcion.trim();
    if (!imagen && !textoLimpio) {
      setErrorForm(
        'Sube una fotografía o escribe brevemente qué sucede para analizar el reporte.'
      );
      return;
    }

    setErrorForm('');
    setAnalizando(true);

    try {
      const res = await clasificarReporte({
        texto: textoLimpio,
        imagen,
      });

      if (res?.coincide_imagen_texto === false) {
        Alert.alert(
          'La descripción no coincide con la imagen',
          res.mensaje_ciudadano ||
          'Lo que escribiste no coincide con lo que se observa en la fotografía. Por favor corrige la descripción o cambia la imagen antes de continuar.'
        );
        return;
      }

      setResultadoIA(res);
      setModalVisible(true);
    } catch (error) {
      setErrorForm(
        error?.message ||
          'No se pudo analizar tu reporte en este momento. Intenta de nuevo.'
      );
    } finally {
      setAnalizando(false);
    }
  };

  const limpiarFormulario = () => {
    setModalVisible(false);
    setResultadoIA(null);
    setImagen(null);
    setDescripcion('');
    setCalle('');
    setNumero('');
    setColonia('');
    setEntrecalle1('');
    setEntrecalle2('');
    setCoords(null);
    setErrorForm('');
  };

  const handleReporteConfirmado = ({
    listaActualizada,
    contactoActualizado,
    irAMisReportes,
  }) => {
    limpiarFormulario();

    if (onReporteCreado) {
      onReporteCreado({
        listaActualizada,
        contactoActualizado,
        irAMisReportes,
      });
    }
  };

  const renderUbicacionIndicador = () => {
    if (gpsEstado === 'buscando') {
      return (
        <View style={styles.coordsWrap}>
          <ActivityIndicator size={13} color={COLORS.gold} />
          <Text style={styles.coordsText} numberOfLines={1}>
            Detectando ubicación...
          </Text>
        </View>
      );
    }
    if (gpsEstado === 'listo' && coords) {
      return (
        <View style={styles.coordsWrap}>
          <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
          <Text style={[styles.coordsText, styles.coordsTextReady]} numberOfLines={1}>
            Ubicación detectada
          </Text>
        </View>
      );
    }
    return (
      <View style={styles.coordsWrap}>
        <Ionicons name="location-outline" size={16} color={COLORS.textSecondary} />
        <Text style={styles.coordsText} numberOfLines={1}>
          Ingresa la dirección del problema
        </Text>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 24}
    >
      <ScrollView
        ref={scrollViewRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Encabezado de sección */}
        <View style={styles.introBlock}>
          <Text style={styles.screenTitle}>Nuevo reporte ciudadano</Text>
          <Text style={styles.screenSubtitle}>
            Agrega una foto o describe lo que ocurre y lo enviaremos al área correspondiente.
          </Text>
        </View>

        {/* 1. Tarjeta de Fotografía */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.stepPill}>
              <Text style={styles.stepPillText}>1</Text>
            </View>
            <Text style={styles.cardTitle}>Fotografía de evidencia</Text>
            <Text style={styles.optionalTag}>Recomendado</Text>
          </View>

          {imagen ? (
            <View style={styles.previewContainer}>
              <Image
                source={{ uri: imagen.uri }}
                style={styles.previewImage}
                resizeMode="cover"
              />
              <TouchableOpacity
                style={styles.removePhotoBtn}
                onPress={() => setImagen(null)}
                activeOpacity={0.85}
              >
                <Ionicons name="close" size={16} color={COLORS.textOnPrimary} />
                <Text style={styles.removePhotoText}>Quitar</Text>
              </TouchableOpacity>

              <View style={styles.previewActionsRow}>
                <TouchableOpacity
                  style={styles.photoActionMini}
                  onPress={seleccionarDesdeCamara}
                  activeOpacity={0.8}
                >
                  <Ionicons name="camera-outline" size={16} color={COLORS.primaryDark} />
                  <Text style={styles.photoActionMiniText}>Tomar otra</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.photoActionMini}
                  onPress={seleccionarDesdeGaleria}
                  activeOpacity={0.8}
                >
                  <Ionicons name="images-outline" size={16} color={COLORS.primaryDark} />
                  <Text style={styles.photoActionMiniText}>Cambiar de galería</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.photoDropzone}>
              <View style={styles.photoIconCircle}>
                <Ionicons name="camera-outline" size={26} color={COLORS.primary} />
              </View>
              <Text style={styles.photoDropTitle}>Agrega una foto del problema</Text>
              <Text style={styles.photoDropSub}>
                Luminarias, basura, árboles, parques o fugas en vía pública.
              </Text>

              <View style={styles.photoButtonsRow}>
                <TouchableOpacity
                  style={styles.photoBtnPrimary}
                  onPress={seleccionarDesdeCamara}
                  activeOpacity={0.85}
                >
                  <Ionicons name="camera" size={18} color={COLORS.textOnPrimary} />
                  <Text style={styles.photoBtnPrimaryText}>Cámara</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.photoBtnSecondary}
                  onPress={seleccionarDesdeGaleria}
                  activeOpacity={0.85}
                >
                  <Ionicons name="images-outline" size={18} color={COLORS.primaryDark} />
                  <Text style={styles.photoBtnSecondaryText}>Galería</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* 2. Tarjeta de Descripción Opcional */}
        <View
          style={styles.card}
          onLayout={(e) => {
            sectionOffsetsRef.current.descripcion = e.nativeEvent.layout.y;
          }}
        >
          <View style={styles.cardHeader}>
            <View style={styles.stepPill}>
              <Text style={styles.stepPillText}>2</Text>
            </View>
            <Text style={styles.cardTitle}>Descripción</Text>
            <Text style={styles.optionalTag}>Opcional</Text>
          </View>

          <TextInput
            style={styles.textArea}
            value={descripcion}
            onChangeText={(text) => {
              setDescripcion(text);
              if (errorForm) setErrorForm('');
            }}
            onFocus={() => scrollToField(sectionOffsetsRef.current.descripcion)}
            placeholder="¿Qué sucede? Opcional si subes foto"
            placeholderTextColor={COLORS.textMuted}
            multiline
            numberOfLines={3}
            maxLength={MAX_TEXT_CHARS}
            textAlignVertical="top"
          />

          <View style={styles.counterRow}>
            <Text style={styles.helperCaption}>
              Puedes describir el problema con tus propias palabras.
            </Text>
            <Text style={styles.charCounter}>
              {descripcion.length}/{MAX_TEXT_CHARS}
            </Text>
          </View>
        </View>

        {/* 3. Tarjeta de Ubicación */}
        <View
          style={styles.card}
          onLayout={(e) => {
            sectionOffsetsRef.current.ubicacion = e.nativeEvent.layout.y;
          }}
        >
          <View style={styles.cardHeader}>
            <View style={styles.stepPill}>
              <Text style={styles.stepPillText}>3</Text>
            </View>
            <Text style={styles.cardTitle}>Ubicación</Text>
          </View>

          <View style={styles.gpsToolbar}>
            {renderUbicacionIndicador()}

            <TouchableOpacity
              style={styles.refreshGpsBtn}
              onPress={() => obtenerUbicacionActual({ mostrarAlerta: true })}
              disabled={gpsEstado === 'buscando'}
              activeOpacity={0.78}
            >
              <Ionicons name="locate-outline" size={15} color={COLORS.primary} />
              <Text style={styles.refreshGpsText}>Actualizar</Text>
            </TouchableOpacity>
          </View>

          <View
            style={styles.rowInputs}
            onLayout={(e) => {
              ubicacionRowOffsetsRef.current.calleRow = e.nativeEvent.layout.y;
            }}
          >
            <View style={[styles.inputGroup, { flex: 2.2 }]}>
              <Text style={styles.inputLabel}>Calle</Text>
              <TextInput
                style={styles.input}
                value={calle}
                onChangeText={setCalle}
                onFocus={() =>
                  scrollToField(
                    sectionOffsetsRef.current.ubicacion +
                      ubicacionRowOffsetsRef.current.calleRow
                  )
                }
                placeholder="Ej. Blvd. Adolfo López Mateos"
                placeholderTextColor={COLORS.textMuted}
              />
            </View>

            <View style={[styles.inputGroup, { flex: 1 }]}>
              <Text style={styles.inputLabel}>Núm.</Text>
              <TextInput
                style={styles.input}
                value={numero}
                onChangeText={setNumero}
                onFocus={() =>
                  scrollToField(
                    sectionOffsetsRef.current.ubicacion +
                      ubicacionRowOffsetsRef.current.calleRow
                  )
                }
                placeholder="S/N"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="number-pad"
              />
            </View>
          </View>

          <View
            style={styles.inputGroup}
            onLayout={(e) => {
              ubicacionRowOffsetsRef.current.coloniaRow = e.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.inputLabel}>Colonia</Text>
            <TextInput
              style={styles.input}
              value={colonia}
              onChangeText={setColonia}
              onFocus={() =>
                scrollToField(
                  sectionOffsetsRef.current.ubicacion +
                    ubicacionRowOffsetsRef.current.coloniaRow
                )
              }
              placeholder="Ej. Zona Centro, Alameda, Las Fuentes..."
              placeholderTextColor={COLORS.textMuted}
            />
          </View>

          <View
            style={styles.rowInputs}
            onLayout={(e) => {
              ubicacionRowOffsetsRef.current.entrecallesRow = e.nativeEvent.layout.y;
            }}
          >
            <View style={[styles.inputGroup, { flex: 1 }]}>
              <Text style={styles.inputLabel}>Entre calle 1 (opcional)</Text>
              <TextInput
                style={styles.input}
                value={entrecalle1}
                onChangeText={setEntrecalle1}
                onFocus={() =>
                  scrollToField(
                    sectionOffsetsRef.current.ubicacion +
                      ubicacionRowOffsetsRef.current.entrecallesRow
                  )
                }
                placeholder="Esquina o referencia"
                placeholderTextColor={COLORS.textMuted}
              />
            </View>

            <View style={[styles.inputGroup, { flex: 1 }]}>
              <Text style={styles.inputLabel}>Entre calle 2 / ref.</Text>
              <TextInput
                style={styles.input}
                value={entrecalle2}
                onChangeText={setEntrecalle2}
                onFocus={() =>
                  scrollToField(
                    sectionOffsetsRef.current.ubicacion +
                      ubicacionRowOffsetsRef.current.entrecallesRow
                  )
                }
                placeholder="Frente a parque, etc."
                placeholderTextColor={COLORS.textMuted}
              />
            </View>
          </View>
        </View>

        {/* Mensaje de error si aplica */}
        {!!errorForm && (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle-outline" size={18} color={COLORS.dangerStrong} />
            <Text style={styles.errorText}>{errorForm}</Text>
          </View>
        )}

        {/* Botón Principal: Revisar reporte */}
        <TouchableOpacity
          style={[styles.analyzeBtn, analizando && styles.analyzeBtnDisabled]}
          onPress={handleAnalizarConIA}
          disabled={analizando}
          activeOpacity={0.86}
        >
          {analizando ? (
            <>
              <ActivityIndicator size="small" color={COLORS.textOnPrimary} />
              <Text style={styles.analyzeBtnText}>Revisando reporte...</Text>
            </>
          ) : (
            <>
              <Ionicons name="arrow-forward-circle-outline" size={20} color={COLORS.goldLight} />
              <Text style={styles.analyzeBtnText}>Revisar reporte</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.footnote}>
          Podrás verificar y editar los detalles antes de enviar tu reporte.
        </Text>
      </ScrollView>

      <ConfirmacionModal
        visible={modalVisible}
        resultado={resultadoIA}
        ubicacion={{
          calle,
          numero,
          colonia,
          entrecalle1,
          entrecalle2,
          latitud: coords?.latitud ?? null,
          longitud: coords?.longitud ?? null,
        }}
        fotoUri={imagen?.uri || null}
        imagen={imagen}
        contactoInicial={contactoGuardado}
        onClose={() => setModalVisible(false)}
        onReporteEnviado={handleReporteConfirmado}
        onJumapaCompletado={limpiarFormulario}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: 140,
  },
  introBlock: {
    marginBottom: SPACING.lg,
  },
  screenTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.primaryDark,
    letterSpacing: -0.3,
  },
  screenSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.md + 2,
    ...SHADOWS.card,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  stepPill: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.primaryTint,
    borderWidth: 1,
    borderColor: '#E5CAD3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  cardTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  optionalTag: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.textMuted,
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  photoDropzone: {
    backgroundColor: COLORS.background,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
  },
  photoIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  photoDropTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  photoDropSub: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 3,
    marginBottom: SPACING.lg,
  },
  photoButtonsRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    width: '100%',
  },
  photoBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.primary,
    paddingVertical: 11,
    borderRadius: RADIUS.sm + 2,
  },
  photoBtnPrimaryText: {
    color: COLORS.textOnPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  photoBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingVertical: 11,
    borderRadius: RADIUS.sm + 2,
  },
  photoBtnSecondaryText: {
    color: COLORS.primaryDark,
    fontSize: 14,
    fontWeight: '700',
  },
  previewContainer: {
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: 208,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
  },
  removePhotoBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(22, 26, 29, 0.78)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  removePhotoText: {
    color: COLORS.textOnPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  previewActionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm + 2,
  },
  photoActionMini: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADIUS.sm + 2,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  photoActionMiniText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  textArea: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14.5,
    lineHeight: 20,
    color: COLORS.textPrimary,
    minHeight: 88,
  },
  counterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  helperCaption: {
    fontSize: 12,
    color: COLORS.textMuted,
    flex: 1,
  },
  charCounter: {
    fontSize: 11.5,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  gpsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  gpsBadgeLoading: {
    backgroundColor: COLORS.goldSoft,
  },
  gpsBadgeReady: {
    backgroundColor: COLORS.successSoft,
  },
  gpsBadgeManual: {
    backgroundColor: COLORS.surfaceAlt,
  },
  gpsBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  gpsToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.sm + 2,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: SPACING.md,
  },
  coordsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  coordsText: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    fontWeight: '600',
    flex: 1,
  },
  coordsTextReady: {
    color: COLORS.success,
  },
  refreshGpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  refreshGpsText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  rowInputs: {
    flexDirection: 'row',
    gap: SPACING.sm + 2,
  },
  inputGroup: {
    marginBottom: SPACING.sm + 2,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 5,
  },
  input: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm + 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: '#F3C0C0',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.dangerStrong,
    fontWeight: '500',
  },
  analyzeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    backgroundColor: COLORS.primaryDark,
    paddingVertical: 16,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    ...SHADOWS.floating,
  },
  analyzeBtnDisabled: {
    opacity: 0.78,
  },
  analyzeBtnText: {
    color: COLORS.textOnPrimary,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  footnote: {
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: SPACING.md,
    lineHeight: 17,
  },
});
