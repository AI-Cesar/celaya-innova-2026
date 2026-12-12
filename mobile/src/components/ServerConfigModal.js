import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DEFAULT_API_BASE_URL,
  getApiBaseUrl,
  normalizarBaseUrl,
  setApiBaseUrl,
  verificarConexionServidor,
} from '../services/api';
import { guardarApiBaseUrl } from '../services/storage';
import { COLORS, RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from '../theme/colors';

export default function ServerConfigModal({ visible, onClose }) {
  const [urlInput, setUrlInput] = useState(getApiBaseUrl());
  const [probando, setProbando] = useState(false);
  const [estado, setEstado] = useState(null); // { ok: bool, texto: string }

  useEffect(() => {
    if (visible) {
      setUrlInput(getApiBaseUrl());
      setEstado(null);
      setProbando(false);
    }
  }, [visible]);

  const handleProbar = async () => {
    const normalizada = normalizarBaseUrl(urlInput);
    setUrlInput(normalizada);
    setProbando(true);
    setEstado(null);
    try {
      const res = await verificarConexionServidor(normalizada);
      setEstado({
        ok: true,
        texto:
          res?.status === 'ok'
            ? 'Conexión correcta con el servidor.'
            : 'Servidor accesible (en modo parcial).',
      });
    } catch (error) {
      setEstado({
        ok: false,
        texto: error?.message || 'No se pudo conectar con esa dirección.',
      });
    } finally {
      setProbando(false);
    }
  };

  const handleGuardar = async () => {
    const normalizada = setApiBaseUrl(urlInput);
    await guardarApiBaseUrl(normalizada);
    onClose();
  };

  const handleRestablecer = async () => {
    setApiBaseUrl(DEFAULT_API_BASE_URL);
    await guardarApiBaseUrl(null);
    setUrlInput(DEFAULT_API_BASE_URL);
    setEstado({ ok: true, texto: 'Dirección restablecida al valor predeterminado.' });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Conexión del servidor</Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.helper}>
            Servidor de producción configurado por defecto. Modifícalo solo para pruebas técnicas.
          </Text>

          <Text style={styles.label}>Dirección del servidor</Text>
          <TextInput
            style={styles.input}
            value={urlInput}
            onChangeText={(v) => {
              setUrlInput(v);
              if (estado) setEstado(null);
            }}
            placeholder={DEFAULT_API_BASE_URL}
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />

          {estado && (
            <View
              style={[
                styles.statusBox,
                estado.ok ? styles.statusBoxOk : styles.statusBoxErr,
              ]}
            >
              <Ionicons
                name={estado.ok ? 'checkmark-circle' : 'alert-circle'}
                size={16}
                color={estado.ok ? COLORS.success : COLORS.dangerStrong}
              />
              <Text
                style={[
                  styles.statusText,
                  { color: estado.ok ? COLORS.success : COLORS.dangerStrong },
                ]}
              >
                {estado.texto}
              </Text>
            </View>
          )}

          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.testBtn}
              onPress={handleProbar}
              disabled={probando}
              activeOpacity={0.8}
            >
              {probando ? (
                <ActivityIndicator size="small" color={COLORS.primaryDark} />
              ) : (
                <Text style={styles.testBtnText}>Probar</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.saveBtn}
              onPress={handleGuardar}
              activeOpacity={0.85}
            >
              <Text style={styles.saveBtnText}>Guardar</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.resetLink}
            onPress={handleRestablecer}
            activeOpacity={0.75}
          >
            <Text style={styles.resetLinkText}>
              Restablecer ({DEFAULT_API_BASE_URL})
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.backdrop,
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    ...SHADOWS.floating,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helper: {
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.textSecondary,
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  input: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm + 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    fontFamily: TYPOGRAPHY.monoFamily,
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.md,
  },
  statusBoxOk: {
    backgroundColor: COLORS.successSoft,
  },
  statusBoxErr: {
    backgroundColor: COLORS.dangerSoft,
  },
  statusText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  testBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADIUS.md - 2,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  saveBtn: {
    flex: 1.4,
    paddingVertical: 12,
    borderRadius: RADIUS.md - 2,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textOnPrimary,
  },
  resetLink: {
    alignItems: 'center',
    marginTop: SPACING.md,
    paddingVertical: 4,
  },
  resetLinkText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
});
