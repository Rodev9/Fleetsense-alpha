import React, { useEffect, useState } from "react";
import {
  SafeAreaView,
  View,
  Text,
  StyleSheet,
  ScrollView,
  Button,
  TouchableOpacity,
  Alert,
} from "react-native";
import { getAllAlerts, AlertRow } from "../db/database";

type FilterType = "all" | "speed" | "stop" | "harsh";

export default function AdminAlertsScreen({ navigation }: any) {
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [filter, setFilter] = useState<FilterType>("all");
  const [isLoading, setIsLoading] = useState(false);

  const loadAlerts = async () => {
    try {
      setIsLoading(true);
      const rows = await getAllAlerts();
      setAlerts(rows);
    } catch (err) {
      console.error("Error cargando alertas:", err);
      Alert.alert("Error", "No se pudieron cargar las alertas.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const filteredAlerts =
    filter === "all"
      ? alerts
      : alerts.filter((a) => a.alert_type === filter);

  const formatDateTime = (iso: string) => {
    const d = new Date(iso);
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
  };

  const getAlertLabel = (type: AlertRow["alert_type"]) => {
    switch (type) {
      case "speed":
        return "Exceso de velocidad";
      case "stop":
        return "Parada prolongada";
      case "harsh":
        return "Movimiento brusco";
      default:
        return type;
    }
  };

  const getAlertColor = (type: AlertRow["alert_type"]) => {
    switch (type) {
      case "speed":
        return styles.badgeSpeed;
      case "stop":
        return styles.badgeStop;
      case "harsh":
        return styles.badgeHarsh;
      default:
        return styles.badgeSpeed;
    }
  };

  const handleViewTrip = (tripId: number) => {
    navigation.navigate("AdminHome", { fromAlertTripId: tripId });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Encabezado */}
        <View style={styles.header}>
          <Text style={styles.title}>Alertas de la flotilla</Text>
          <Text style={styles.subtitle}>
            Excesos de velocidad, paradas prolongadas y movimientos bruscos.
          </Text>
        </View>

        {/* Barra de acciones */}
        <View style={styles.topRow}>
          <TouchableOpacity
            style={styles.smallButton}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.smallButtonText}>← Volver</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.smallButton}
            onPress={loadAlerts}
            disabled={isLoading}
          >
            <Text style={styles.smallButtonText}>
              {isLoading ? "Actualizando..." : "⟳ Recargar"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Filtros */}
        <View style={styles.filtersRow}>
          <FilterChip
            label="Todas"
            active={filter === "all"}
            onPress={() => setFilter("all")}
          />
          <FilterChip
            label="Velocidad"
            active={filter === "speed"}
            onPress={() => setFilter("speed")}
          />
          <FilterChip
            label="Paradas"
            active={filter === "stop"}
            onPress={() => setFilter("stop")}
          />
          <FilterChip
            label="Bruscos"
            active={filter === "harsh"}
            onPress={() => setFilter("harsh")}
          />
        </View>

        {/* Lista */}
        <ScrollView style={styles.list}>
          {filteredAlerts.length === 0 ? (
            <Text style={styles.emptyText}>
              No hay alertas para este filtro.
            </Text>
          ) : (
            filteredAlerts.map((a) => (
              <View key={a.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View>
                    <Text style={styles.cardTitle}>
                      Viaje #{a.trip_id}
                    </Text>
                    <Text style={styles.cardSub}>
                      Chofer: {a.driver_name} (ID: {a.driver_user_id})
                    </Text>
                    <Text style={styles.cardSub}>
                      Camión: {a.truck_number || "—"}
                    </Text>
                  </View>
                  <View style={[styles.badgeBase, getAlertColor(a.alert_type)]}>
                    <Text style={styles.badgeText}>
                      {getAlertLabel(a.alert_type)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.infoText}>
                  Fecha / hora:{" "}
                  <Text style={styles.bold}>
                    {formatDateTime(a.timestamp)}
                  </Text>
                </Text>

                <Text style={styles.infoText}>
                  Velocidad asociada:{" "}
                  <Text style={styles.bold}>
                    {a.speed != null ? `${a.speed.toFixed(1)} km/h` : "—"}
                  </Text>
                </Text>

                <Text style={styles.infoText}>
                  Ubicación:{" "}
                  <Text style={styles.bold}>
                    {a.latitude.toFixed(5)}, {a.longitude.toFixed(5)}
                  </Text>
                </Text>

                <View style={styles.buttonsRow}>
                  <Button
                    title="Ver viaje"
                    onPress={() => handleViewTrip(a.trip_id)}
                  />
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

type FilterChipProps = {
  label: string;
  active: boolean;
  onPress: () => void;
};

function FilterChip({ label, active, onPress }: FilterChipProps) {
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.chipActive]}
      onPress={onPress}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const DARK_BLUE = "#0d1b2a";
const MID_BLUE = "#1b263b";
const CARD_BLUE = "#10263f";
const ACCENT_BLUE = "#1976d2";

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: DARK_BLUE,
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12, // ⬅ baja todo un poco en iPhone
    backgroundColor: DARK_BLUE,
  },
  header: {
    marginBottom: 10,
  },
  title: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#ffffff",
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13,
    color: "#cfd8dc",
    textAlign: "center",
    marginTop: 4,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  smallButton: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: MID_BLUE,
  },
  smallButtonText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "600",
  },
  filtersRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: 8,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ACCENT_BLUE,
  },
  chipActive: {
    backgroundColor: ACCENT_BLUE,
  },
  chipText: {
    fontSize: 12,
    color: ACCENT_BLUE,
  },
  chipTextActive: {
    color: "#ffffff",
  },
  list: {
    flex: 1,
  },
  emptyText: {
    marginTop: 16,
    textAlign: "center",
    color: "#cfd8dc",
  },
  card: {
    backgroundColor: CARD_BLUE,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#1f3450",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#ffffff",
  },
  cardSub: {
    fontSize: 12,
    color: "#b0bec5",
  },
  badgeBase: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  badgeText: {
    fontSize: 11,
    color: "#ffffff",
    fontWeight: "600",
  },
  badgeSpeed: {
    backgroundColor: "#ef6c00",
  },
  badgeStop: {
    backgroundColor: "#c62828",
  },
  badgeHarsh: {
    backgroundColor: "#6a1b9a",
  },
  infoText: {
    fontSize: 13,
    marginTop: 2,
    color: "#e0e0e0",
  },
  bold: {
    fontWeight: "600",
  },
  buttonsRow: {
    marginTop: 8,
    alignItems: "flex-start",
  },
});
