import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SIAC_STATUSES, SPACING } from '../theme/colors';

const TIMELINE_STEPS = [
  { codigo: 1, label: 'Recibido' },
  { codigo: 2, label: 'En proceso' },
  { codigo: 3, label: 'Resuelto' },
];

/**
 * Indicador visual del avance de un reporte:
 * - Estados 1..3: línea de tiempo de 3 pasos (Recibido -> En proceso -> Resuelto).
 * - Estado 4: aviso claro de "No procede" en lugar de un 4.° paso en la barra.
 */
export default function SiacStatusBar({ estatusCodigo = 1, observacion = '' }) {
  const codigo = [1, 2, 3, 4].includes(Number(estatusCodigo))
    ? Number(estatusCodigo)
    : 1;
  const actual = SIAC_STATUSES[codigo];
  const esNoProcede = codigo === 4;

  if (esNoProcede) {
    return (
      <View style={styles.container}>
        <View style={styles.noProcedeCard}>
          <View style={styles.noProcedeHeader}>
            <Ionicons name="close-circle" size={18} color={actual.color} />
            <Text style={[styles.noProcedeTitle, { color: actual.color }]}>
              No procede
            </Text>
          </View>
          <Text style={styles.noProcedeMessage}>
            {observacion ||
              'Este reporte fue marcado como no procedente. Verifica los datos o levanta un nuevo reporte.'}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: actual.bg, borderColor: actual.border },
          ]}
        >
          <Ionicons name={actual.icon} size={14} color={actual.color} />
          <Text style={[styles.statusBadgeText, { color: actual.color }]}>
            {actual.nombre}
          </Text>
        </View>
      </View>

      <View style={styles.stepsRow}>
        {TIMELINE_STEPS.map((step, index) => {
          const isCurrent = step.codigo === codigo;
          const isCompleted = step.codigo < codigo || (codigo === 3 && step.codigo === 3);
          const isReached = isCurrent || isCompleted;

          let circleBg = COLORS.surface;
          let circleBorder = COLORS.borderStrong;

          if (isCompleted || isCurrent) {
            circleBg = actual.color;
            circleBorder = actual.color;
          }

          const showConnector = index < TIMELINE_STEPS.length - 1;
          const connectorFilled = step.codigo < codigo;

          return (
            <View
              key={step.codigo}
              style={[
                styles.stepWrapper,
                index === TIMELINE_STEPS.length - 1 && styles.stepWrapperLast,
              ]}
            >
              <View style={styles.nodeTrackRow}>
                <View
                  style={[
                    styles.nodeCircle,
                    {
                      backgroundColor: circleBg,
                      borderColor: circleBorder,
                    },
                  ]}
                >
                  {isCompleted ? (
                    <Ionicons name="checkmark" size={12} color={COLORS.textOnPrimary} />
                  ) : isCurrent ? (
                    <View style={styles.currentDot} />
                  ) : null}
                </View>

                {showConnector && (
                  <View
                    style={[
                      styles.connector,
                      connectorFilled && { backgroundColor: actual.color },
                    ]}
                  />
                )}
              </View>

              <Text
                style={[
                  styles.stepLabel,
                  isReached && styles.stepLabelActive,
                  isCurrent && { color: actual.color, fontWeight: '700' },
                ]}
                numberOfLines={1}
              >
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>

      {!!observacion && <Text style={styles.observacion}>{observacion}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginBottom: SPACING.md,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  stepWrapper: {
    flex: 1,
  },
  stepWrapperLast: {
    flex: 0.75,
  },
  nodeTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  nodeCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.textOnPrimary,
  },
  connector: {
    flex: 1,
    height: 2.5,
    backgroundColor: COLORS.border,
    marginHorizontal: 6,
    borderRadius: 2,
  },
  stepLabel: {
    marginTop: 6,
    fontSize: 11.5,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  stepLabelActive: {
    color: COLORS.textSecondary,
  },
  observacion: {
    marginTop: SPACING.sm + 2,
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textSecondary,
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
  },
  noProcedeCard: {
    backgroundColor: '#F4ECEE',
    borderWidth: 1,
    borderColor: '#D7BEC5',
    borderRadius: RADIUS.md - 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  noProcedeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  noProcedeTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  noProcedeMessage: {
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.textPrimary,
  },
});
