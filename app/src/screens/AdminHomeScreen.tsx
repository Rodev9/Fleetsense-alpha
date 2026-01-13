// src/screens/AdminHomeScreen.tsx

import React, { useEffect, useState } from "react";
import {
  SafeAreaView,
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystemLegacy from "expo-file-system/legacy";
import QRCode from "react-native-qrcode-svg";

import {
  getTripsApi,
  Trip,
  clearToken,
  clearAuthUser,
  deleteTripApi,
  getToken,
} from "../services/api";

import { getTripReport, type TripReport } from "../db/database";

// 👇 AJUSTA ESTA IP A LA DE TU BACKEND
import { API_BASE_URL } from "../config";

// ==========================
// HELPERS DE FECHA/HORA
// ==========================


function hasExplicitTimezone(s: string): boolean {
  // termina en Z o trae +hh:mm / -hh:mm / +hhmm / -hhmm
  return /Z$|[+-]\d{2}:?\d{2}$/.test(s);
}

function parseDateFlexible(value: string): Date | null {
  if (!value) return null;

  // ISO con "T"
  if (value.includes("T")) {
    
    const iso = hasExplicitTimezone(value) ? value : `${value}Z`;
    const d = new Date(iso);
    if (!isNaN(d.getTime())) return d;
  }

  
  const [datePart, timePart] = value.split(" ");
  if (!datePart) return null;

  const [yStr, mStr, dStr] = datePart.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);

  if (!year || !month || !day) return null;

  let hour = 0,
    minute = 0,
    second = 0;

  if (timePart) {
    const [hStr, minStr, sStr] = timePart.split(":");
    hour = Number(hStr) || 0;
    minute = Number(minStr) || 0;
    second = Number(sStr) || 0;
  }

  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  const d = new Date(ms);

  if (isNaN(d.getTime())) return null;
  return d;
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";

  const d = parseDateFlexible(value) ?? new Date(value);
  if (isNaN(d.getTime())) return value;


  try {
    const fmt = new Intl.DateTimeFormat("es-MX", {
      timeZone: "America/Mexico_City",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });

    return fmt.format(d);
  } catch {

    const cdmxMs = d.getTime() - 6 * 60 * 60 * 1000;
    const c = new Date(cdmxMs);

    const pad2 = (n: number) => String(n).padStart(2, "0");
    const yyyy = c.getUTCFullYear();
    const mm = pad2(c.getUTCMonth() + 1);
    const dd = pad2(c.getUTCDate());
    let hh = c.getUTCHours();
    const min = pad2(c.getUTCMinutes());
    const sec = pad2(c.getUTCSeconds());

    const ampm = hh >= 12 ? "p. m." : "a. m.";
    hh = hh % 12;
    if (hh === 0) hh = 12;

    return `${dd}/${mm}/${yyyy} ${hh}:${min}:${sec} ${ampm}`;
  }
}


function isLikelyDateString(str: string): boolean {
  return /^\d{4}-\d{2}-\d{2}/.test(str);
}


function fixReportTimestamps(report: TripReport): TripReport {
  const clone: any = JSON.parse(JSON.stringify(report));

  function walk(obj: any) {
    if (!obj || typeof obj !== "object") return;

    for (const key of Object.keys(obj)) {
      const val = obj[key];

      if (typeof val === "string" && isLikelyDateString(val)) {
        obj[key] = formatDateTime(val);
      } else if (val && typeof val === "object") {
        walk(val);
      }
    }
  }

  walk(clone);
  return clone as TripReport;
}

// ==========================
// COMPONENTE PRINCIPAL
// ==========================

type AdminHomeProps = {
  navigation: any;
  route: any;
};

export default function AdminHomeScreen({ navigation }: AdminHomeProps) {
  const [trips, setTrips] = useState<Trip[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [generatingPdfId, setGeneratingPdfId] = useState<number | null>(null);
  const [generatingJsonId, setGeneratingJsonId] = useState<number | null>(null);
  const [previewQrTripId, setPreviewQrTripId] = useState<number | null>(null);
  const [deletingTripId, setDeletingTripId] = useState<number | null>(null);

  const handleDeleteTrip = (tripId: number) => {
    Alert.alert(
      "Eliminar viaje",
      "¿Seguro que deseas eliminar este viaje y sus reportes?",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            try {
              setDeletingTripId(tripId);
              await deleteTripApi(tripId);
              await loadTrips(); // recargar lista desde el backend
            } catch (err: any) {
              console.error("Error al eliminar viaje:", err);
              Alert.alert(
                "Error",
                err?.message || "No se pudo eliminar el viaje."
              );
            } finally {
              setDeletingTripId(null);
            }
          },
        },
      ]
    );
  };

  // 🔹 Ahora los viajes vienen del BACKEND → visibles en cualquier cel admin
  const loadTrips = async () => {
    try {
      setIsLoading(true);
      const rows = await getTripsApi();
      setTrips(rows);
    } catch (err) {
      console.error("Error cargando viajes:", err);
      Alert.alert(
        "Error",
        "No se pudieron cargar los viajes desde el servidor."
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTrips();
  }, []);

  const handleGeneratePdf = async (trip: Trip) => {
    try {
      setGeneratingPdfId(trip.id);

      const token = await getToken();
      if (!token) {
        Alert.alert("Error", "No hay token de sesión.");
        return;
      }

      const response = await fetch(
        `${API_BASE_URL}/api/v1/trips/${trip.id}/report-html`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            "ngrok-skip-browser-warning": "true",
            "User-Agent": "FleetSenseMobile/1.0",
          },
        }
      );

      if (!response.ok) {
        const txt = await response.text();
        console.error(
          "Error obteniendo HTML de reporte:",
          response.status,
          txt
        );
        Alert.alert(
          "Error",
          "No se pudo obtener el reporte desde el servidor."
        );
        return;
      }

      const data = (await response.json()) as { html: string };
      const html = data.html;

      const { uri } = await Print.printToFileAsync({ html });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: `Reporte viaje #${trip.id}`,
        });
      } else {
        Alert.alert("PDF generado", "El PDF se generó correctamente.");
      }
    } catch (error: any) {
      console.error("Error al generar PDF:", error);
      Alert.alert(
        "Error",
        "Ocurrió un problema al generar o compartir el PDF."
      );
    } finally {
      setGeneratingPdfId(null);
    }
  };

  const handleGenerateJson = async (trip: Trip) => {
    try {
      setGeneratingJsonId(trip.id);

      let payload: any = trip;

      try {
        const localReport = (await getTripReport(trip.id)) as TripReport | null;
        if (localReport) {
          payload = fixReportTimestamps(localReport);
        }
      } catch (e) {
        console.warn(
          "No se pudo obtener TripReport local para JSON, usando datos simples:",
          e
        );
      }

      const jsonString = JSON.stringify(payload, null, 2);

      const baseDir =
        FileSystemLegacy.documentDirectory ?? FileSystemLegacy.cacheDirectory;

      if (!baseDir) {
        Alert.alert(
          "Error",
          "No se encontró un directorio válido para guardar el archivo JSON."
        );
        return;
      }

      const fileName = `reporte_viaje_${trip.id}.json`;
      const fileUri = baseDir + fileName;

      await FileSystemLegacy.writeAsStringAsync(fileUri, jsonString, {
        encoding: "utf8",
      });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(fileUri, {
          mimeType: "application/json",
          dialogTitle: `Reporte JSON viaje #${trip.id}`,
        });
      } else {
        Alert.alert("JSON generado", `Archivo guardado en: ${fileUri}`);
      }
    } catch (error) {
      console.error("Error al generar JSON:", error);
      Alert.alert("Error", "No se pudo generar o compartir el JSON.");
    } finally {
      setGeneratingJsonId(null);
    }
  };

  const handleShowQr = (tripId: number) => {
    setPreviewQrTripId(tripId);
  };

  const handleCloseQr = () => {
    setPreviewQrTripId(null);
  };

  const handleLogout = async () => {
    try {
      await clearToken();
      await clearAuthUser();
    } catch {
      // ignore
    }
    navigation.reset({
      index: 0,
      routes: [{ name: "Login" }],
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Encabezado */}
        <View style={styles.header}>
          <Text style={styles.title}>Panel del Administrador</Text>
          <Text style={styles.subtitle}>
            Monitoreo de viajes, reportes y alertas de la flotilla.
          </Text>
        </View>

        {/* Barra de acciones superiores */}
        <View style={styles.topActions}>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={loadTrips}
            disabled={isLoading}
          >
            <Text style={styles.actionButtonText}>
              {isLoading ? "Actualizando..." : "⟳ Refrescar"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => navigation.navigate("AdminAlerts")}
          >
            <Text style={styles.actionButtonText}>Notificaciones</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => navigation.navigate("AdminUsers")}
          >
            <Text style={styles.actionButtonText}>Usuarios</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, styles.logoutButton]}
            onPress={handleLogout}
          >
            <Text style={styles.logoutText}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>

        {/* Lista de viajes (del BACKEND) */}
        <ScrollView style={styles.list}>
          {trips.length === 0 && !isLoading ? (
            <Text style={styles.emptyText}>
              No hay viajes registrados todavía.
            </Text>
          ) : (
            trips.map((trip) => (
              <View key={trip.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>
                    Viaje #{trip.id} · {trip.truck_number || "Camión sin ID"}
                  </Text>
                  <Text style={styles.cardSub}>
                    Chofer: {trip.driver_name}{" "}
                    {trip.driver_code ? `(${trip.driver_code})` : ""}
                  </Text>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.label}>Origen:</Text>
                  <Text style={styles.value}>{trip.origin || "—"}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.label}>Destino:</Text>
                  <Text style={styles.value}>{trip.destination || "—"}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.label}>Inicio:</Text>
                  <Text style={styles.value}>
                    {formatDateTime(trip.start_time as any)}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.label}>Fin:</Text>
                  <Text style={styles.value}>
                    {trip.end_time ? formatDateTime(trip.end_time as any) : "—"}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.label}>Distancia:</Text>
                  <Text style={styles.value}>
                    {trip.distance_km.toFixed(2)} km
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.label}>Vel. promedio:</Text>
                  <Text style={styles.value}>
                    {trip.avg_speed.toFixed(2)} km/h
                  </Text>
                </View>

                <View style={styles.cardButtonsRow}>
                  <TouchableOpacity
                    style={styles.deleteButton}
                    onPress={() => handleDeleteTrip(trip.id)}
                    disabled={deletingTripId === trip.id}
                  >
                    {deletingTripId === trip.id ? (
                      <ActivityIndicator color="#c62828" />
                    ) : (
                      <Text style={styles.deleteButtonText}>Eliminar</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryButton}
                    onPress={() => handleShowQr(trip.id)}
                  >
                    <Text style={styles.secondaryButtonText}>Ver QR</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryButton}
                    onPress={() => handleGenerateJson(trip)}
                    disabled={generatingJsonId === trip.id}
                  >
                    {generatingJsonId === trip.id ? (
                      <ActivityIndicator color="#1976d2" />
                    ) : (
                      <Text style={styles.secondaryButtonText}>
                        Reporte JSON
                      </Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.primaryButton}
                    onPress={() => handleGeneratePdf(trip)}
                    disabled={generatingPdfId === trip.id}
                  >
                    {generatingPdfId === trip.id ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.primaryButtonText}>PDF</Text>
                    )}
                  </TouchableOpacity>
                </View>

                {previewQrTripId === trip.id && (
                  <View style={styles.qrContainer}>
                    <Text style={styles.qrTitle}>QR de viaje #{trip.id}</Text>
                    <QRCode
                      value={JSON.stringify({
                        v: 1,
                        type: "trip",
                        tripId: trip.id,
                        driver: trip.driver_name,
                        truck: trip.truck_number,
                        start: trip.start_time,
                      })}
                      size={140}
                    />
                    <TouchableOpacity
                      style={styles.qrCloseButton}
                      onPress={handleCloseQr}
                    >
                      <Text style={styles.qrCloseText}>Cerrar QR</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const DARK_BLUE = "#0d1b2a";
const MID_BLUE = "#1b263b";
const ACCENT_BLUE = "#1976d2";

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: DARK_BLUE,
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    backgroundColor: DARK_BLUE,
  },
  header: {
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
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
  topActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
    gap: 6,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: MID_BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  actionButtonText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#ffffff",
  },
  logoutButton: {
    backgroundColor: "#ffffff",
  },
  logoutText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#c62828",
  },
  list: {
    flex: 1,
  },
  emptyText: {
    marginTop: 20,
    textAlign: "center",
    color: "#cfd8dc",
  },
  card: {
    backgroundColor: "#f5f5f5",
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#eceff1",
  },
  cardHeader: {
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: MID_BLUE,
  },
  cardSub: {
    fontSize: 13,
    color: "#546e7a",
  },
  infoRow: {
    flexDirection: "row",
    marginTop: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: "#37474f",
    width: 90,
  },
  value: {
    fontSize: 13,
    color: "#455a64",
    flexShrink: 1,
  },
  cardButtonsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
    gap: 8,
  },
  primaryButton: {
    flex: 0.8,
    backgroundColor: ACCENT_BLUE,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "600",
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: ACCENT_BLUE,
    paddingVertical: 8,
    alignItems: "center",
  },
  secondaryButtonText: {
    color: ACCENT_BLUE,
    fontSize: 12,
    fontWeight: "600",
  },
  qrContainer: {
    marginTop: 12,
    alignItems: "center",
  },
  qrTitle: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
    color: MID_BLUE,
  },
  qrCloseButton: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#eeeeee",
  },
  qrCloseText: {
    fontSize: 12,
    color: "#37474f",
  },
  deleteButton: {
    flex: 0.9,
    backgroundColor: "#ffebee",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#c62828",
    paddingVertical: 8,
    alignItems: "center",
  },
  deleteButtonText: {
    color: "#c62828",
    fontSize: 12,
    fontWeight: "600",
  },
});
