import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { enviarReporte, JUMAPA_URL } from '../services/api';
import {
  EMPTY_CONTACT,
  guardarContacto,
  guardarReporteLocal,
} from '../services/storage';
import {
  COLORS,
  PRIORITY_STYLES,
  RADIUS,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
} from '../theme/colors';

function formatearUbicacionCorta(ubicacion) {
  if (!ubicacion) return 'Celaya, Gto.';
  const calleNum = [ubicacion.calle, ubicacion.numero]
    .filter((v) => v && String(v).trim())
    .join(' #');
  const partes = [calleNum, ubicacion.colonia].filter(
    (v) => v && String(v).trim()
  );
  return partes.length > 0 ? partes.join(', ') : 'Ubicación capturada en Celaya';
}

export default function ConfirmacionModal({
  visible,
  resultado,
  ubicacion,
  fotoUri,
  imagen,
  contactoInicial,
  onClose,
  onReporteEnviado,
  onJumapaCompletado,
}) {
  const insets = useSafeAreaInsets();

  const [descripcionFormal, setDescripcionFormal] = useState('');
  const [contacto, setContacto] = useState({ ...EMPTY_CONTACT });
  const [contactoAbierto, setContactoAbierto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');
  const [folioExito, setFolioExito] = useState(null);

  const scrollViewRef = useRef(null);
  const sectionOffsetsRef = useRef({ descripcion: 0, contacto: 0 });
  const contactFieldOffsetsRef = useRef({
    nombre: 0,
    telefono: 0,
    correo: 0,
    domicilio: 0,
  });

  const scrollToModalField = (targetY) => {
    setTimeout(() => {
      scrollViewRef.current?.scrollTo({
        y: Math.max(0, targetY - 20),
        animated: true,
      });
    }, 140);
  };

  useEffect(() => {
    if (visible && resultado) {
      setDescripcionFormal(resultado.descripcion_formal || '');
      setContacto({ ...EMPTY_CONTACT, ...(contactoInicial || {}) });
      setContactoAbierto(false);
      setEnviando(false);
      setErrorEnvio('');
      setFolioExito(null);
    }
  }, [visible, resultado, contactoInicial]);

  if (!resultado) return null;

  const esValido = Boolean(resultado.es_valido);
  const esJumapa = Boolean(resultado.es_jumapa);
  const enCatalogoSiac = Boolean(resultado.en_catalogo_siac && resultado.claveServicio);
  const prioridadStyle =
    PRIORITY_STYLES[resultado.prioridad] || PRIORITY_STYLES.Media;

  const tieneContactoGuardado = Boolean(
    contacto.nombre.trim() || contacto.telefono.trim() || contacto.correo.trim()
  );

  const handleAbrirJumapa = async () => {
    const url = resultado.url_redireccion || JUMAPA_URL;
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert(
          'No se pudo abrir el enlace',
          `Visita manualmente el portal oficial de JUMAPA:\n${url}`
        );
      }
    } catch {
      Alert.alert(
        'Enlace de JUMAPA',
        `Abre esta dirección en tu navegador:\n${url}`
      );
    } finally {
      if (onJumapaCompletado) {
        onJumapaCompletado();
      } else {
        onClose();
      }
    }
  };

  const handleEnviarOficial = async () => {
    const peticionLimpia = descripcionFormal.trim();
    if (!peticionLimpia) {
      setErrorEnvio('La descripción no puede estar vacía.');
      return;
    }

    setErrorEnvio('');
    setEnviando(true);

    try {
      // Guardar datos de contacto localmente para futuros reportes
      const contactoGuardado = await guardarContacto(contacto);

      const payload = {
        claveArea: resultado.claveArea,
        claveServicio: resultado.claveServicio,
        claveColonia: ubicacion?.claveColonia || null,
        colonia: (ubicacion?.colonia || '').trim(),
        calle: (ubicacion?.calle || '').trim(),
        numero: (ubicacion?.numero || '').trim() || 'S/N',
        entrecalle1: (ubicacion?.entrecalle1 || '').trim(),
        entrecalle2: (ubicacion?.entrecalle2 || '').trim(),
        peticion: peticionLimpia,
        nombreSolicitante: contactoGuardado.nombre || 'CIUDADANO APP',
        domicilioSolicitante: contactoGuardado.domicilio || '',
        telefono: contactoGuardado.telefono || '',
        mail: contactoGuardado.correo || '',
        latitud: ubicacion?.latitud ?? null,
        longitud: ubicacion?.longitud ?? null,
        fotoUri: fotoUri || null,
        imagen: imagen || null,
        categoria_legible: resultado.categoria_legible,
        servicio_oficial: resultado.servicio_oficial,
        prioridad: resultado.prioridad,
        tiempo_respuesta_dias: resultado.tiempo_respuesta_dias,
      };

      const respuesta = await enviarReporte(payload);
      const folioOficial = String(respuesta.Column1 || respuesta.folio);

      const nuevoRegistroLocal = {
        folio: folioOficial,
        Column1: folioOficial,
        pendiente_sincronizar: Boolean(respuesta.pendiente_sincronizar),
        fecha: respuesta.fecha_registro || new Date().toISOString(),
        ultima_actualizacion: respuesta.fecha_registro || new Date().toISOString(),
        fotoUri: fotoUri || null,
        categoria_legible: resultado.categoria_legible,
        servicio_oficial: resultado.servicio_oficial,
        claveArea: resultado.claveArea,
        claveServicio: resultado.claveServicio,
        prioridad: resultado.prioridad,
        tiempo_respuesta_dias: resultado.tiempo_respuesta_dias,
        descripcion_formal: peticionLimpia,
        ubicacion: {
          calle: respuesta.reporte?.calle || payload.calle,
          numero: respuesta.reporte?.numero || payload.numero,
          colonia: respuesta.reporte?.colonia || payload.colonia,
          entrecalle1: payload.entrecalle1,
          entrecalle2: payload.entrecalle2,
          latitud: payload.latitud,
          longitud: payload.longitud,
        },
        estatus_codigo: respuesta.estatus_codigo || 1,
        estatus_texto: respuesta.estatus_texto || 'Recibido',
        observacion:
          respuesta.mensaje ||
          'Tu reporte fue recibido y está registrado para atención municipal.',
      };

      const listaActualizada = await guardarReporteLocal(nuevoRegistroLocal);

      setFolioExito({
        folio: folioOficial,
        registro: nuevoRegistroLocal,
        listaActualizada,
        contactoGuardado,
      });
    } catch (error) {
      setErrorEnvio(
        error?.message || 'Ocurrió un error al enviar el reporte. Intenta de nuevo.'
      );
    } finally {
      setEnviando(false);
    }
  };

  const handleFinalizarExito = (irAMisReportes) => {
    if (folioExito && onReporteEnviado) {
      onReporteEnviado({
        listaActualizada: folioExito.listaActualizada,
        contactoActualizado: folioExito.contactoGuardado,
        irAMisReportes,
      });
    } else {
      onClose();
    }
  };

  const renderContenidoExito = () => (
    <View style={styles.successContainer}>
      <View style={styles.successIconCircle}>
        <Ionicons name="checkmark-circle" size={48} color={COLORS.success} />
      </View>

      <Text style={styles.successTitle}>¡Reporte enviado con éxito!</Text>
      <Text style={styles.successSubtitle}>
        Tu reporte quedó registrado ante el Gobierno Municipal de Celaya.
      </Text>

      <View style={styles.folioCard}>
        <Text style={styles.folioCaption}>NÚMERO DE FOLIO</Text>
        <Text style={styles.folioNumber}>#{folioExito.folio}</Text>
        <View style={styles.folioMetaDivider} />
        <View style={styles.folioMetaRow}>
          <Text style={styles.folioMetaLabel}>Área</Text>
          <Text style={styles.folioMetaValue} numberOfLines={1}>
            {resultado.categoria_legible}
          </Text>
        </View>
        {!!resultado.servicio_oficial && (
          <View style={styles.folioMetaRow}>
            <Text style={styles.folioMetaLabel}>Tipo de reporte</Text>
            <Text style={styles.folioMetaValue} numberOfLines={2}>
              {resultado.servicio_oficial}
            </Text>
          </View>
        )}
        <View style={styles.folioMetaRow}>
          <Text style={styles.folioMetaLabel}>Tiempo estimado de atención</Text>
          <Text style={styles.folioMetaValue}>
            {resultado.tiempo_respuesta_dias || 'Por confirmar'}
          </Text>
        </View>
        <View style={styles.folioMetaRow}>
          <Text style={styles.folioMetaLabel}>Ubicación</Text>
          <Text style={styles.folioMetaValue} numberOfLines={2}>
            {formatearUbicacionCorta(folioExito.registro?.ubicacion || ubicacion)}
          </Text>
        </View>
      </View>

      <View style={styles.savedHintRow}>
        <Ionicons name="bookmark-outline" size={16} color={COLORS.success} />
        <Text style={styles.savedHintText}>
          Guardado automáticamente en la pestaña Mis Reportes.
        </Text>
      </View>

      <TouchableOpacity
        style={styles.primaryButton}
        onPress={() => handleFinalizarExito(true)}
        activeOpacity={0.85}
      >
        <Ionicons name="document-text-outline" size={19} color={COLORS.textOnPrimary} />
        <Text style={styles.primaryButtonText}>Ver en Mis Reportes</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.secondaryButton}
        onPress={() => handleFinalizarExito(false)}
        activeOpacity={0.8}
      >
        <Text style={styles.secondaryButtonText}>Hacer otro reporte</Text>
      </TouchableOpacity>
    </View>
  );

  const renderContenidoInvalido = () => (
    <View style={styles.alertBlock}>
      <View style={styles.invalidCard}>
        <View style={styles.invalidHeader}>
          <View style={styles.invalidIconWrap}>
            <Ionicons name="alert-circle" size={26} color={COLORS.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.invalidTitle}>Reporte no válido</Text>
            <Text style={styles.invalidSub}>
              {resultado.categoria_legible || 'Evidencia insuficiente'}
            </Text>
          </View>
        </View>

        <Text style={styles.invalidMessage}>
          {resultado.mensaje_ciudadano ||
            'No pudimos identificar una incidencia urbana válida. Por favor revisa tu fotografía o agrega más detalles.'}
        </Text>
      </View>

      <View style={styles.tipBox}>
        <Ionicons name="bulb-outline" size={18} color={COLORS.gold} />
        <Text style={styles.tipText}>
          Consejo: enfoca claramente el problema en vía pública (lámpara apagada, basura acumulada, rama caída) o descríbelo brevemente.
        </Text>
      </View>

      <TouchableOpacity
        style={styles.primaryButton}
        onPress={onClose}
        activeOpacity={0.85}
      >
        <Ionicons name="create-outline" size={19} color={COLORS.textOnPrimary} />
        <Text style={styles.primaryButtonText}>Corregir reporte</Text>
      </TouchableOpacity>
    </View>
  );

  const renderContenidoJumapa = () => (
    <View style={styles.alertBlock}>
      <View style={styles.topBadgesRow}>
        <View style={styles.categoryChip}>
          <Ionicons name="water-outline" size={14} color={COLORS.primaryDark} />
          <Text style={styles.categoryChipText}>
            {resultado.categoria_legible || 'Agua / JUMAPA'}
          </Text>
        </View>
        <View
          style={[
            styles.priorityBadge,
            {
              backgroundColor: prioridadStyle.bg,
              borderColor: prioridadStyle.border,
            },
          ]}
        >
          <View style={[styles.priorityDot, { backgroundColor: prioridadStyle.dot }]} />
          <Text style={[styles.priorityText, { color: prioridadStyle.text }]}>
            {prioridadStyle.label}
          </Text>
        </View>
      </View>

      <View style={styles.jumapaCard}>
        <View style={styles.jumapaHeader}>
          <View style={styles.jumapaIconWrap}>
            <Ionicons name="water" size={24} color={COLORS.gold} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.jumapaKicker}>CASO ESPECIAL • JUMAPA CELAYA</Text>
            <Text style={styles.jumapaTitle}>Atención directa en Ventanilla Virtual</Text>
          </View>
        </View>

        <Text style={styles.jumapaMessage}>
          {resultado.mensaje_ciudadano ||
            'Los reportes de agua potable, fugas y drenaje se atienden directamente en el portal oficial de JUMAPA Celaya.'}
        </Text>

        {!!resultado.descripcion_formal && (
          <View style={styles.jumapaSummaryBox}>
            <Text style={styles.jumapaSummaryLabel}>Resumen detectado</Text>
            <Text style={styles.jumapaSummaryText}>
              {resultado.descripcion_formal}
            </Text>
          </View>
        )}

        <Text style={styles.jumapaUrlText}>{resultado.url_redireccion || JUMAPA_URL}</Text>
      </View>

      <TouchableOpacity
        style={[styles.primaryButton, styles.jumapaButton]}
        onPress={handleAbrirJumapa}
        activeOpacity={0.85}
      >
        <Ionicons name="open-outline" size={19} color={COLORS.textOnPrimary} />
        <Text style={styles.primaryButtonText}>Ir a Ventanilla Virtual JUMAPA</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.secondaryButton}
        onPress={onClose}
        activeOpacity={0.8}
      >
        <Text style={styles.secondaryButtonText}>Volver al formulario</Text>
      </TouchableOpacity>
    </View>
  );

  const renderContenidoSIAC = () => (
    <View>
      {/* Cabecera de clasificación: categoría + prioridad + confianza */}
      <View style={styles.topBadgesRow}>
        <View style={styles.categoryChip}>
          <Ionicons name="shield-checkmark-outline" size={14} color={COLORS.primaryDark} />
          <Text style={styles.categoryChipText}>
            {resultado.categoria_legible}
          </Text>
        </View>

        <View
          style={[
            styles.priorityBadge,
            {
              backgroundColor: prioridadStyle.bg,
              borderColor: prioridadStyle.border,
            },
          ]}
        >
          <View style={[styles.priorityDot, { backgroundColor: prioridadStyle.dot }]} />
          <Text style={[styles.priorityText, { color: prioridadStyle.text }]}>
            {prioridadStyle.label}
          </Text>
        </View>
      </View>

      {/* Tarjeta de tipo de reporte y tiempo estimado */}
      <View style={styles.classificationCard}>
        <View style={styles.classField}>
          <Text style={styles.classLabel}>Tipo de reporte</Text>
          <Text style={styles.classValue}>
            {resultado.servicio_oficial || resultado.categoria_legible || 'Atención ciudadana'}
          </Text>
        </View>

        <View style={styles.classDivider} />

        <View style={styles.timeRow}>
          <Ionicons name="time-outline" size={17} color={COLORS.gold} />
          <Text style={styles.timeLabel}>Tiempo estimado de atención:</Text>
          <Text style={styles.timeValue}>
            {resultado.tiempo_respuesta_dias || 'Por confirmar'}
          </Text>
        </View>
      </View>

      {/* Mensaje ciudadano amable */}
      {enCatalogoSiac && !!resultado.mensaje_ciudadano && (
        <View style={styles.citizenMessageBox}>
          <Ionicons
            name="chatbubble-ellipses-outline"
            size={17}
            color={COLORS.primaryDark}
            style={{ marginTop: 2 }}
          />
          <Text style={styles.citizenMessageText}>
            {resultado.mensaje_ciudadano}
          </Text>
        </View>
      )}

      {/* Aviso si es incidencia real pero fuera de cobertura automática */}
      {!enCatalogoSiac && (
        <View style={styles.outOfCatalogBox}>
          <Ionicons name="information-circle-outline" size={18} color={COLORS.gold} />
          <Text style={styles.outOfCatalogText}>
            Este tipo de incidencia aún no está disponible para envío automático desde la app. Puedes comunicarte directamente a atención ciudadana municipal.
          </Text>
        </View>
      )}

      {/* Aviso suave si conviene agregar más detalle */}
      {resultado.requiere_mas_detalle && enCatalogoSiac && (
        <View style={styles.outOfCatalogBox}>
          <Ionicons name="bulb-outline" size={18} color={COLORS.gold} />
          <Text style={styles.outOfCatalogText}>
            Si lo deseas, agrega un poco más de detalle en la descripción antes de enviar.
          </Text>
        </View>
      )}

      {/* Descripción editable */}
      <View
        style={styles.fieldBlock}
        onLayout={(e) => {
          sectionOffsetsRef.current.descripcion = e.nativeEvent.layout.y;
        }}
      >
        <View style={styles.fieldHeaderRow}>
          <Text style={styles.fieldLabel}>Descripción (puedes editarla)</Text>
        </View>
        <TextInput
          style={styles.textarea}
          value={descripcionFormal}
          onChangeText={setDescripcionFormal}
          onFocus={() => scrollToModalField(sectionOffsetsRef.current.descripcion)}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
          placeholder="Escribe o ajusta los detalles de tu reporte..."
          placeholderTextColor={COLORS.textMuted}
        />
      </View>

      {/* Resumen de evidencia y ubicación */}
      <View style={styles.summaryStrip}>
        {fotoUri ? (
          <Image source={{ uri: fotoUri }} style={styles.summaryThumb} />
        ) : (
          <View style={styles.summaryThumbPlaceholder}>
            <Ionicons name="document-text-outline" size={20} color={COLORS.primaryDark} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.summaryLabel}>Ubicación del reporte</Text>
          <Text style={styles.summaryValue} numberOfLines={2}>
            {formatearUbicacionCorta(ubicacion)}
          </Text>
          {(ubicacion?.entrecalle1 || ubicacion?.entrecalle2) ? (
            <Text style={styles.summaryRefs} numberOfLines={1}>
              Ref:{' '}
              {[ubicacion?.entrecalle1, ubicacion?.entrecalle2]
                .filter(Boolean)
                .join(' y ')}
            </Text>
          ) : null}
        </View>
      </View>

      {/* Sección colapsable de datos de contacto (AsyncStorage) */}
      <View
        style={styles.contactCard}
        onLayout={(e) => {
          sectionOffsetsRef.current.contacto = e.nativeEvent.layout.y;
        }}
      >
        <TouchableOpacity
          style={styles.contactHeader}
          onPress={() => setContactoAbierto((prev) => !prev)}
          activeOpacity={0.75}
        >
          <View style={styles.contactHeaderLeft}>
            <Ionicons name="person-circle-outline" size={20} color={COLORS.primaryDark} />
            <View style={{ flex: 1 }}>
              <Text style={styles.contactTitle}>Datos de contacto</Text>
              <Text style={styles.contactSubtitle} numberOfLines={1}>
                {tieneContactoGuardado
                  ? [contacto.nombre, contacto.telefono].filter(Boolean).join(' • ')
                  : 'Opcional • Se guardan para futuros reportes'}
              </Text>
            </View>
          </View>

          <View style={styles.contactHeaderRight}>
            {tieneContactoGuardado && (
              <View style={styles.savedPill}>
                <Text style={styles.savedPillText}>Guardado</Text>
              </View>
            )}
            <Ionicons
              name={contactoAbierto ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={COLORS.textSecondary}
            />
          </View>
        </TouchableOpacity>

        {contactoAbierto && (
          <View style={styles.contactBody}>
            <Text style={styles.contactPrivacyNote}>
              Se guardan únicamente en tu dispositivo para no volver a pedirlos.
            </Text>

            <View
              style={styles.inputGroup}
              onLayout={(e) => {
                contactFieldOffsetsRef.current.nombre = e.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.smallLabel}>Nombre completo</Text>
              <TextInput
                style={styles.input}
                value={contacto.nombre}
                onChangeText={(v) => setContacto((c) => ({ ...c, nombre: v }))}
                onFocus={() =>
                  scrollToModalField(
                    sectionOffsetsRef.current.contacto +
                      contactFieldOffsetsRef.current.nombre
                  )
                }
                placeholder="Ej. María González López"
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="words"
              />
            </View>

            <View
              style={styles.inputGroup}
              onLayout={(e) => {
                contactFieldOffsetsRef.current.telefono = e.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.smallLabel}>Teléfono</Text>
              <TextInput
                style={styles.input}
                value={contacto.telefono}
                onChangeText={(v) => setContacto((c) => ({ ...c, telefono: v }))}
                onFocus={() =>
                  scrollToModalField(
                    sectionOffsetsRef.current.contacto +
                      contactFieldOffsetsRef.current.telefono
                  )
                }
                placeholder="Ej. 4611234567"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="phone-pad"
                maxLength={15}
              />
            </View>

            <View
              style={styles.inputGroup}
              onLayout={(e) => {
                contactFieldOffsetsRef.current.correo = e.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.smallLabel}>Correo electrónico</Text>
              <TextInput
                style={styles.input}
                value={contacto.correo}
                onChangeText={(v) => setContacto((c) => ({ ...c, correo: v }))}
                onFocus={() =>
                  scrollToModalField(
                    sectionOffsetsRef.current.contacto +
                      contactFieldOffsetsRef.current.correo
                  )
                }
                placeholder="correo@ejemplo.com"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <View
              style={styles.inputGroup}
              onLayout={(e) => {
                contactFieldOffsetsRef.current.domicilio = e.nativeEvent.layout.y;
              }}
            >
              <Text style={styles.smallLabel}>Domicilio del solicitante</Text>
              <TextInput
                style={styles.input}
                value={contacto.domicilio}
                onChangeText={(v) => setContacto((c) => ({ ...c, domicilio: v }))}
                onFocus={() =>
                  scrollToModalField(
                    sectionOffsetsRef.current.contacto +
                      contactFieldOffsetsRef.current.domicilio
                  )
                }
                placeholder="Calle, número y colonia"
                placeholderTextColor={COLORS.textMuted}
              />
            </View>
          </View>
        )}
      </View>

      {!!errorEnvio && (
        <View style={styles.errorBanner}>
          <Ionicons name="warning-outline" size={16} color={COLORS.dangerStrong} />
          <Text style={styles.errorBannerText}>{errorEnvio}</Text>
        </View>
      )}

      {/* Botón principal de envío */}
      {enCatalogoSiac ? (
        <TouchableOpacity
          style={[styles.primaryButton, enviando && styles.buttonDisabled]}
          onPress={handleEnviarOficial}
          disabled={enviando}
          activeOpacity={0.85}
        >
          {enviando ? (
            <>
              <ActivityIndicator size="small" color={COLORS.textOnPrimary} />
              <Text style={styles.primaryButtonText}>Enviando reporte...</Text>
            </>
          ) : (
            <>
              <Ionicons name="send" size={18} color={COLORS.textOnPrimary} />
              <Text style={styles.primaryButtonText}>Enviar reporte</Text>
            </>
          )}
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={onClose}
          activeOpacity={0.85}
        >
          <Ionicons name="arrow-back" size={18} color={COLORS.textOnPrimary} />
          <Text style={styles.primaryButtonText}>Volver y editar reporte</Text>
        </TouchableOpacity>
      )}

      {enCatalogoSiac && !enviando && (
        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={onClose}
          activeOpacity={0.8}
        >
          <Text style={styles.secondaryButtonText}>Cancelar y regresar</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!enviando) {
          if (folioExito) {
            handleFinalizarExito(false);
          } else {
            onClose();
          }
        }
      }}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 24 : 0}
      >
        <View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
        >
          <View style={styles.handle} />

          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>
                {folioExito
                  ? 'Reporte enviado'
                  : !esValido
                  ? 'Revisa tu evidencia'
                  : esJumapa
                  ? 'Atención por JUMAPA'
                  : 'Revisa tu reporte'}
              </Text>
            </View>

            {!enviando && (
              <TouchableOpacity
                style={styles.closeIconBtn}
                onPress={() =>
                  folioExito ? handleFinalizarExito(false) : onClose()
                }
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView
            ref={scrollViewRef}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            {folioExito
              ? renderContenidoExito()
              : !esValido
              ? renderContenidoInvalido()
              : esJumapa
              ? renderContenidoJumapa()
              : renderContenidoSIAC()}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.backdrop,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    borderTopWidth: 2,
    borderColor: COLORS.goldLight,
    ...SHADOWS.floating,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.borderStrong,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  sheetKicker: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.gold,
    letterSpacing: 0.9,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginTop: 2,
  },
  closeIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: 140,
  },
  topBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primaryTint,
    borderWidth: 1,
    borderColor: '#E5CAD3',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  categoryChipText: {
    color: COLORS.primaryDark,
    fontSize: 13,
    fontWeight: '700',
  },
  priorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  priorityDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  priorityText: {
    fontSize: 12,
    fontWeight: '700',
  },
  classificationCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.card,
  },
  classField: {
    gap: 4,
  },
  classLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  classValue: {
    fontSize: 15.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 21,
  },
  classSubMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  classDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: SPACING.md,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  timeLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  timeValue: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  citizenMessageBox: {
    flexDirection: 'row',
    gap: SPACING.sm,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#EBD3DC',
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  citizenMessageText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.textPrimary,
  },
  outOfCatalogBox: {
    flexDirection: 'row',
    gap: SPACING.sm,
    backgroundColor: COLORS.goldSoft,
    borderWidth: 1,
    borderColor: COLORS.goldLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  outOfCatalogText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.textPrimary,
  },
  fieldBlock: {
    marginBottom: SPACING.md,
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  fieldLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  fieldHint: {
    fontSize: 11.5,
    color: COLORS.textMuted,
  },
  textarea: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
    minHeight: 86,
  },
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  summaryThumb: {
    width: 50,
    height: 50,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surfaceAlt,
  },
  summaryThumbPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  summaryValue: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  summaryRefs: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  contactCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: SPACING.lg,
    overflow: 'hidden',
  },
  contactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  contactHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
  },
  contactTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  contactSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  contactHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  savedPill: {
    backgroundColor: COLORS.successSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  savedPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.success,
  },
  contactBody: {
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  contactPrivacyNote: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  inputGroup: {
    gap: 4,
  },
  smallLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  input: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm + 2,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: '#F3C0C0',
    padding: SPACING.md,
    borderRadius: RADIUS.sm + 2,
    marginBottom: SPACING.md,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.dangerStrong,
    fontWeight: '500',
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 15,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.md,
    ...SHADOWS.floating,
  },
  jumapaButton: {
    backgroundColor: COLORS.primaryDark,
  },
  buttonDisabled: {
    opacity: 0.72,
  },
  primaryButtonText: {
    color: COLORS.textOnPrimary,
    fontSize: 15.5,
    fontWeight: '700',
  },
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    marginTop: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  secondaryButtonText: {
    color: COLORS.textSecondary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  alertBlock: {
    gap: SPACING.md,
  },
  invalidCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: '#E4BAC7',
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  invalidHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  invalidIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  invalidTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  invalidSub: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  invalidMessage: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  tipBox: {
    flexDirection: 'row',
    gap: SPACING.sm,
    backgroundColor: COLORS.goldSoft,
    borderWidth: 1,
    borderColor: COLORS.goldLight,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
  },
  tipText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textPrimary,
  },
  jumapaCard: {
    backgroundColor: COLORS.goldSoft,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  jumapaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  jumapaIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.goldLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jumapaKicker: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.gold,
    letterSpacing: 0.7,
  },
  jumapaTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginTop: 2,
  },
  jumapaMessage: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  jumapaSummaryBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.sm + 2,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  jumapaSummaryLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  jumapaSummaryText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  jumapaUrlText: {
    fontSize: 12,
    color: COLORS.primaryDark,
    fontWeight: '600',
    fontFamily: TYPOGRAPHY.monoFamily,
  },
  successContainer: {
    alignItems: 'stretch',
  },
  successIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.successSoft,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: SPACING.md,
  },
  successTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.primaryDark,
    textAlign: 'center',
  },
  successSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: SPACING.lg,
  },
  folioCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderColor: COLORS.gold,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    ...SHADOWS.card,
  },
  folioCaption: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.gold,
    letterSpacing: 1,
    textAlign: 'center',
  },
  folioNumber: {
    fontSize: 34,
    fontWeight: '800',
    color: COLORS.primaryDark,
    fontFamily: TYPOGRAPHY.monoFamily,
    textAlign: 'center',
    marginTop: 4,
  },
  folioMetaDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: SPACING.md,
  },
  folioMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.md,
    marginBottom: 6,
  },
  folioMetaLabel: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  folioMetaValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  savedHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: SPACING.lg,
  },
  savedHintText: {
    fontSize: 12.5,
    color: COLORS.success,
    fontWeight: '600',
  },
});
