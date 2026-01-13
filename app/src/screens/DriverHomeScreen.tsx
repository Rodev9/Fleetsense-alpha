// src/screens/DriverHomeScreen.tsx

import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
} from "react-native";
import * as Location from "expo-location";
import {
  AuthUser,
  getAuthUser,
  createTripApi,
  finishTripApi,
  createAlertApi,
} from "../services/api";

type Props = {
  navigation: any;
  route?: { params?: { user?: AuthUser } };
};

type LocationObject = Location.LocationObject;

export default function DriverHomeScreen({ navigation, route }: Props) {
  const [user, setUser] = useState<AuthUser | null>(null);

  // Datos básicos del chofer
  const [driverName, setDriverName] = useState<string>("Chofer");
  const [driverCode, setDriverCode] = useState<string>("");

  const [truckNumber, setTruckNumber] = useState("");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");

  const [isTripActive, setIsTripActive] = useState(false);
  const [tripStartTime, setTripStartTime] = useState<Date | null>(null);
  const [lastTripDuration, setLastTripDuration] = useState<string | null>(null);

  const [currentLocation, setCurrentLocation] =
    useState<LocationObject | null>(null);
  const [hasLocationPermission, setHasLocationPermission] = useState<
    boolean | null
  >(null);

  const [totalDistanceKm, setTotalDistanceKm] = useState(0);
  const lastLocationRef = useRef<LocationObject | null>(null);
  const locationSubscription = useRef<Location.LocationSubscription | null>(
    null
  );

  // ID del viaje creado en el backend (state)
  const [currentTripId, setCurrentTripId] = useState<number | null>(null);

  // ==========================
  // REFS 
  // ==========================
  const userRef = useRef<AuthUser | null>(null);
  const tripIdRef = useRef<number | null>(null);
  const isTripActiveRef = useRef<boolean>(false);
  const truckNumberRef = useRef<string>("");

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    tripIdRef.current = currentTripId;
  }, [currentTripId]);

  useEffect(() => {
    isTripActiveRef.current = isTripActive;
  }, [isTripActive]);

  useEffect(() => {
    truckNumberRef.current = truckNumber;
  }, [truckNumber]);

  // ==========================
  // DETECCIÓN DE EVENTOS (GPS/Speed/Stop/Harsh)
  // ==========================
  const lastGpsPingAtRef = useRef<number>(0);
  const lastSpeedAlertAtRef = useRef<number>(0);
  const stopStartAtRef = useRef<number | null>(null);
  const lastHarshAlertAtRef = useRef<number>(0);
  const lastSpeedSampleRef = useRef<{ t: number; v: number } | null>(null);

  // Ajustes (afinables)
  const GPS_PING_EVERY_MS = 10_000;
  const SPEED_ALERT_COOLDOWN_MS = 30_000;
  const STOP_SPEED_THRESHOLD_MPS = 1.0; // ~3.6 km/h
  const STOP_MIN_DURATION_MS = 60_000;
  const HARSH_ACCEL_THRESHOLD_MPS2 = 3.0;
  const HARSH_COOLDOWN_MS = 30_000;

  const speedMps = (loc: LocationObject) => loc.coords.speed ?? 0;
  const speedKmh = (mps: number) => mps * 3.6;

  // ==========================
  // CARGAR USUARIO + PERMISOS
  // ==========================
  useEffect(() => {
    const init = async () => {
      const userFromRoute = route?.params?.user;
      if (userFromRoute) {
        setUser(userFromRoute);
        setDriverName(userFromRoute.name);
        setDriverCode(userFromRoute.user_code);
      } else {
        const stored = await getAuthUser().catch(() => null);
        if (stored) {
          setUser(stored);
          setDriverName(stored.name);
          setDriverCode(stored.user_code);
        }
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setHasLocationPermission(false);
        Alert.alert(
          "Permiso requerido",
          "La app necesita acceso a la ubicación para registrar el viaje."
        );
      } else {
        setHasLocationPermission(true);
      }
    };

    init();

    return () => {
      stopLocationUpdates();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ==========================
  // MANEJO DE UBICACIÓN
  // ==========================
  const startLocationUpdates = async () => {
    if (locationSubscription.current) return;

    try {
      const sub = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          distanceInterval: 10,
        },
        (location) => {
          setCurrentLocation(location);
          updateDistance(location);

          // ✅ TELEMETRÍA (sin await para no bloquear callback)
          handleTelemetry(location).catch((e) =>
            console.log("telemetry error:", String(e))
          );
        }
      );
      locationSubscription.current = sub;
    } catch (err) {
      console.error("Error iniciando seguimiento de ubicación:", err);
      Alert.alert(
        "Error de GPS",
        "No se pudo iniciar el seguimiento de ubicación."
      );
    }
  };

  const stopLocationUpdates = () => {
    if (locationSubscription.current) {
      locationSubscription.current.remove();
      locationSubscription.current = null;
    }
    lastLocationRef.current = null;
  };

  const updateDistance = (newLocation: LocationObject) => {
    const last = lastLocationRef.current;
    if (last) {
      const d = haversineDistance(
        last.coords.latitude,
        last.coords.longitude,
        newLocation.coords.latitude,
        newLocation.coords.longitude
      );
      setTotalDistanceKm((prev) => prev + d);
    }
    lastLocationRef.current = newLocation;
  };

  const haversineDistance = (
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number => {
    const R = 6371;
    const dLat = deg2rad(lat2 - lat1);
    const dLon = deg2rad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(deg2rad(lat1)) *
        Math.cos(deg2rad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  const deg2rad = (deg: number) => (deg * Math.PI) / 180;

  // ==========================
  // ✅ TELEMETRÍA -> ALERTAS BACKEND (REF-SAFE)
  // ==========================
  const safeSendAlert = async (
    alert_type: string,
    location: LocationObject,
    speed?: number
  ) => {
    const u = userRef.current;
    const tripId = tripIdRef.current;
    const active = isTripActiveRef.current;

    if (!u || !tripId || !active) return;

    try {
      const payload = {
        trip_id: tripId,
        alert_type,
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        speed:
          typeof speed === "number"
            ? speed
            : location.coords.speed ?? undefined,
        driver_user_id: u.id,
        driver_name: u.name,
        truck_number: truckNumberRef.current || undefined,
        timestamp: new Date().toISOString(),
      };

      // 🔎 log ligero (puedes apagarlo luego)
      console.log("➡️ alert:", alert_type, "trip", tripId);

      await createAlertApi(payload);
    } catch (e: any) {
      console.log(
        "❌ createAlertApi failed:",
        alert_type,
        String(e?.message || e)
      );
    }
  };

  const handleTelemetry = async (location: LocationObject) => {
    const u = userRef.current;
    const tripId = tripIdRef.current;
    const active = isTripActiveRef.current;

    if (!u || !tripId || !active) return;

    const now = Date.now();
    const v = speedMps(location);

    // 1) GPS ping (para ruta)
    if (now - lastGpsPingAtRef.current >= GPS_PING_EVERY_MS) {
      lastGpsPingAtRef.current = now;
      await safeSendAlert("gps", location, v);
    }

    // 2) Overspeed
    const limitKmh = u.overspeed_limit_kmh ?? 100;
    if (
      speedKmh(v) >= limitKmh &&
      now - lastSpeedAlertAtRef.current >= SPEED_ALERT_COOLDOWN_MS
    ) {
      lastSpeedAlertAtRef.current = now;
      await safeSendAlert("speed", location, v);
    }

    // 3) Stop
    if (v <= STOP_SPEED_THRESHOLD_MPS) {
      if (stopStartAtRef.current == null) {
        stopStartAtRef.current = now;
      } else if (now - stopStartAtRef.current >= STOP_MIN_DURATION_MS) {
        stopStartAtRef.current = now + 9999999;
        await safeSendAlert("stop", location, v);
      }
    } else {
      stopStartAtRef.current = null;
    }

    // 4) Harsh (aprox)
    const last = lastSpeedSampleRef.current;
    if (last) {
      const dt = (now - last.t) / 1000;
      if (dt > 0.3) {
        const a = (v - last.v) / dt;
        if (
          Math.abs(a) >= HARSH_ACCEL_THRESHOLD_MPS2 &&
          now - lastHarshAlertAtRef.current >= HARSH_COOLDOWN_MS
        ) {
          lastHarshAlertAtRef.current = now;
          await safeSendAlert("harsh", location, v);
        }
      }
    }
    lastSpeedSampleRef.current = { t: now, v };
  };

  // ==========================
  // MANEJO DEL VIAJE
  // ==========================
  const handleStartTrip = async () => {
    if (!truckNumber || !origin || !destination) {
      Alert.alert(
        "Campos incompletos",
        "Completa número de camión, origen y destino."
      );
      return;
    }

    const u = userRef.current;
    if (!u) {
      Alert.alert(
        "Error",
        "No se encontró información del usuario. Inicia sesión de nuevo."
      );
      return;
    }

    if (hasLocationPermission === false) {
      Alert.alert(
        "Sin permisos",
        "Habilita permisos de ubicación para iniciar el viaje."
      );
      return;
    }

    try {
      const start = new Date();

      // reset refs de eventos
      lastGpsPingAtRef.current = 0;
      lastSpeedAlertAtRef.current = 0;
      stopStartAtRef.current = null;
      lastHarshAlertAtRef.current = 0;
      lastSpeedSampleRef.current = null;

      // set estado + ref activo ANTES del async
      setIsTripActive(true);
      isTripActiveRef.current = true;

      setTripStartTime(start);
      setLastTripDuration(null);
      setTotalDistanceKm(0);
      lastLocationRef.current = null;

      // Crear viaje en backend
      const trip = await createTripApi({
        driver_id: u.id,
        driver_code: u.user_code,
        driver_name: u.name,
        truck_number: truckNumber || undefined,
        origin: origin || undefined,
        destination: destination || undefined,
        start_time: start.toISOString(),
      });

      setCurrentTripId(trip.id);
      tripIdRef.current = trip.id; // ✅ CLAVE

      await startLocationUpdates();

      // manda un primer ping inmediato
      try {
        const first = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        await safeSendAlert("gps", first, first.coords.speed ?? 0);
      } catch {
        // ignore
      }
    } catch (err: any) {
      console.error("Error al iniciar viaje:", err);
      Alert.alert(
        "Error",
        err?.message || "No se pudo crear el viaje en el servidor."
      );
      setIsTripActive(false);
      isTripActiveRef.current = false;
      setTripStartTime(null);
      setCurrentTripId(null);
      tripIdRef.current = null;
    }
  };

  const handleEndTrip = async () => {
    if (!isTripActiveRef.current || !tripStartTime) {
      Alert.alert("Sin viaje activo", "No hay un viaje activo para finalizar.");
      return;
    }

    stopLocationUpdates();
    setIsTripActive(false);
    isTripActiveRef.current = false;

    const endTime = new Date();
    const diffMs = endTime.getTime() - tripStartTime.getTime();
    const diffMinutes = Math.max(1, Math.floor(diffMs / 1000 / 60));
    const diffHours = diffMinutes / 60;

    const durationStr =
      diffHours >= 1
        ? `${Math.floor(diffHours)} h ${diffMinutes % 60} min`
        : `${diffMinutes} min`;

    setLastTripDuration(durationStr);

    const avgSpeed =
      diffHours > 0 ? totalDistanceKm / diffHours : totalDistanceKm;

    const tripId = tripIdRef.current;

    if (tripId) {
      try {
        await finishTripApi(tripId, {
          end_time: endTime.toISOString(),
          distance_km: totalDistanceKm,
          avg_speed: avgSpeed,
        });
      } catch (err: any) {
        console.error("Error al finalizar viaje en backend:", err);
        Alert.alert(
          "Error",
          err?.message ||
            "No se pudo guardar el cierre del viaje en el servidor."
        );
      } finally {
        setCurrentTripId(null);
        tripIdRef.current = null;
      }
    }

    Alert.alert(
      "Viaje finalizado",
      `Duración: ${durationStr}\nDistancia: ${totalDistanceKm.toFixed(
        2
      )} km\nVelocidad promedio: ${avgSpeed.toFixed(1)} km/h`
    );
  };

  const handleLogout = () => {
    navigation.replace("Login");
  };

  // ==========================
  // RENDER
  // ==========================
  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Panel de chofer</Text>
            <Text style={styles.subtitle}>
              Bienvenido,{" "}
              <Text style={{ color: "#38bdf8" }}>
                {driverName || "Chofer"}
              </Text>
            </Text>
            {driverCode ? (
              <Text style={styles.subtitleSmall}>ID: {driverCode}</Text>
            ) : null}
            {user?.overspeed_limit_kmh != null ? (
              <Text style={styles.subtitleSmall}>
                Límite: {user.overspeed_limit_kmh.toFixed(0)} km/h
              </Text>
            ) : null}
          </View>

          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Text style={styles.logoutText}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Datos del viaje</Text>

          <TextInput
            style={styles.input}
            placeholder="Número de camión"
            placeholderTextColor="#6b7280"
            value={truckNumber}
            onChangeText={setTruckNumber}
          />

          <TextInput
            style={styles.input}
            placeholder="Origen"
            placeholderTextColor="#6b7280"
            value={origin}
            onChangeText={setOrigin}
          />

          <TextInput
            style={styles.input}
            placeholder="Destino"
            placeholderTextColor="#6b7280"
            value={destination}
            onChangeText={setDestination}
          />

          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>Estado del viaje:</Text>
            <Text
              style={[
                styles.statusValue,
                { color: isTripActive ? "#22c55e" : "#f97316" },
              ]}
            >
              {isTripActive ? "En curso" : "Inactivo"}
            </Text>
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>Distancia</Text>
              <Text style={styles.metricValue}>
                {totalDistanceKm.toFixed(2)} km
              </Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>Última duración</Text>
              <Text style={styles.metricValue}>
                {lastTripDuration ?? "--"}
              </Text>
            </View>
          </View>

          <View style={styles.buttonsRow}>
            {!isTripActive ? (
              <TouchableOpacity
                style={[styles.mainButton, { backgroundColor: "#22c55e" }]}
                onPress={handleStartTrip}
              >
                <Text style={styles.mainButtonText}>Empezar viaje</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.mainButton, { backgroundColor: "#ef4444" }]}
                onPress={handleEndTrip}
              >
                <Text style={styles.mainButtonText}>Terminar viaje</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Ubicación actual</Text>
          {currentLocation ? (
            <>
              <Text style={styles.infoText}>
                Lat: {currentLocation.coords.latitude.toFixed(5)}
              </Text>
              <Text style={styles.infoText}>
                Lon: {currentLocation.coords.longitude.toFixed(5)}
              </Text>
              <Text style={styles.infoText}>
                Velocidad:{" "}
                {currentLocation.coords.speed != null
                  ? `${(currentLocation.coords.speed * 3.6).toFixed(1)} km/h`
                  : "N/A"}
              </Text>
            </>
          ) : (
            <Text style={styles.infoText}>
              Aún no hay ubicación disponible.
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#020617",
  },
  scroll: {
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 32,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
    alignItems: "flex-start",
  },
  title: {
    color: "#e5e7eb",
    fontSize: 22,
    fontWeight: "bold",
  },
  subtitle: {
    color: "#9ca3af",
    fontSize: 14,
    marginTop: 4,
  },
  subtitleSmall: {
    color: "#6b7280",
    fontSize: 12,
    marginTop: 2,
  },
  logoutButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#f97373",
  },
  logoutText: {
    color: "#fca5a5",
    fontSize: 12,
  },
  card: {
    backgroundColor: "#020617",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    marginBottom: 16,
  },
  sectionTitle: {
    color: "#e5e7eb",
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 12,
  },
  input: {
    backgroundColor: "#0f172a",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#e5e7eb",
    borderWidth: 1,
    borderColor: "#1e293b",
    marginBottom: 10,
    fontSize: 14,
  },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
    marginBottom: 8,
  },
  statusLabel: {
    color: "#9ca3af",
    fontSize: 13,
  },
  statusValue: {
    fontSize: 13,
    fontWeight: "600",
  },
  metricsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginVertical: 8,
  },
  metricItem: {
    flex: 1,
  },
  metricLabel: {
    color: "#9ca3af",
    fontSize: 12,
    marginBottom: 4,
  },
  metricValue: {
    color: "#e5e7eb",
    fontSize: 14,
    fontWeight: "600",
  },
  buttonsRow: {
    marginTop: 8,
    flexDirection: "row",
    justifyContent: "center",
  },
  mainButton: {
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 24,
  },
  mainButtonText: {
    color: "#f9fafb",
    fontSize: 14,
    fontWeight: "600",
  },
  infoText: {
    color: "#9ca3af",
    fontSize: 13,
    marginTop: 2,
  },
});
