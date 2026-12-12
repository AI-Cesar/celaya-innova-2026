import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppHeader from './src/components/AppHeader';
import BottomTabBar from './src/components/BottomTabBar';
import ServerConfigModal from './src/components/ServerConfigModal';
import SplashView from './src/components/SplashView';
import ReportarScreen from './src/screens/ReportarScreen';
import MisReportesScreen from './src/screens/MisReportesScreen';
import {
  DEFAULT_API_BASE_URL,
  esIpLocal,
  setApiBaseUrl,
} from './src/services/api';
import {
  cargarApiBaseUrl,
  cargarContacto,
  cargarReportes,
  EMPTY_CONTACT,
} from './src/services/storage';
import { COLORS } from './src/theme/colors';

function MainApp() {
  const [activeTab, setActiveTab] = useState('reportar');
  const [reportes, setReportes] = useState([]);
  const [contacto, setContacto] = useState({ ...EMPTY_CONTACT });
  const [splashVisible, setSplashVisible] = useState(true);
  const [splashMounted, setSplashMounted] = useState(true);
  const [serverModalVisible, setServerModalVisible] = useState(false);

  useEffect(() => {
    let activo = true;

    // Despierta silenciosamente el servidor de Render en segundo plano al abrir la app
    fetch(`${DEFAULT_API_BASE_URL}/health`).catch(() => {});

    async function hidratarDatos() {
      const inicio = Date.now();
      const [reportesGuardados, contactoGuardado, apiUrlGuardada] =
        await Promise.all([
          cargarReportes(),
          cargarContacto(),
          cargarApiBaseUrl(),
        ]);

      if (!activo) return;

      if (apiUrlGuardada && !esIpLocal(apiUrlGuardada)) {
        setApiBaseUrl(apiUrlGuardada);
      } else {
        setApiBaseUrl(DEFAULT_API_BASE_URL);
      }
      setReportes(reportesGuardados);
      setContacto(contactoGuardado);

      // Asegura transición limpia de la pantalla institucional de carga
      const transcurrido = Date.now() - inicio;
      const esperaRestante = Math.max(0, 800 - transcurrido);
      setTimeout(() => {
        if (!activo) return;
        setSplashVisible(false);
        setTimeout(() => {
          if (activo) setSplashMounted(false);
        }, 320);
      }, esperaRestante);
    }

    hidratarDatos();
    return () => {
      activo = false;
    };
  }, []);

  const handleReporteCreado = ({
    listaActualizada,
    contactoActualizado,
    irAMisReportes,
  }) => {
    if (Array.isArray(listaActualizada)) {
      setReportes(listaActualizada);
    }
    if (contactoActualizado) {
      setContacto(contactoActualizado);
    }
    if (irAMisReportes) {
      setActiveTab('mis-reportes');
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar style={splashVisible ? 'dark' : 'light'} />

      <AppHeader onLogoPress={() => setServerModalVisible(true)} />

      <View style={styles.content}>
        <View
          style={[
            styles.tabPane,
            activeTab !== 'reportar' && styles.tabPaneHidden,
          ]}
        >
          <ReportarScreen
            contactoGuardado={contacto}
            onReporteCreado={handleReporteCreado}
          />
        </View>

        <View
          style={[
            styles.tabPane,
            activeTab !== 'mis-reportes' && styles.tabPaneHidden,
          ]}
        >
          <MisReportesScreen
            reportes={reportes}
            onActualizarReportes={setReportes}
            onIrAReportar={() => setActiveTab('reportar')}
          />
        </View>
      </View>

      <BottomTabBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        reportesCount={reportes.length}
      />

      <ServerConfigModal
        visible={serverModalVisible}
        onClose={() => setServerModalVisible(false)}
      />

      {splashMounted && <SplashView visible={splashVisible} />}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MainApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    flex: 1,
  },
  tabPane: {
    flex: 1,
  },
  tabPaneHidden: {
    display: 'none',
  },
});
