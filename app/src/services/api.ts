// src/services/api.ts

import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL as RAW_API_BASE_URL, NGROK_HEADERS } from "../config";

// ==========================
// NORMALIZACIÓN BASE URL
// ==========================

function normalizeBaseUrl(url: string): string {
  // quita espacios
  let u = (url || "").trim();
  // quita slash final
  if (u.endsWith("/")) u = u.slice(0, -1);
  return u;
}

const API_BASE_URL = normalizeBaseUrl(RAW_API_BASE_URL);

// ==========================
// TIPOS BÁSICOS
// ==========================

export type UserRole = "admin" | "driver";

export interface AuthUser {
  id: number;
  user_code: string;
  name: string;
  role: UserRole;
  overspeed_limit_kmh: number;
}

export interface LoginBackendResponse {
  token: string;
  user: AuthUser;
}

// ==========================
// STORAGE: TOKEN + USER
// ==========================

const TOKEN_KEY = "fleetsense_token";
const USER_KEY = "fleetsense_user";

export async function saveToken(token: string): Promise<void> {
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

export async function getToken(): Promise<string | null> {
  return AsyncStorage.getItem(TOKEN_KEY);
}

export async function clearToken(): Promise<void> {
  await AsyncStorage.removeItem(TOKEN_KEY);
}

export async function saveAuthUser(user: AuthUser): Promise<void> {
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
}

export async function getAuthUser(): Promise<AuthUser | null> {
  const raw = await AsyncStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export async function clearAuthUser(): Promise<void> {
  await AsyncStorage.removeItem(USER_KEY);
}

// ==========================
// FETCH ROBUSTO (anti-ngrok HTML + timeout estable RN)
// ==========================

function buildHeaders(extra: Record<string, string> = {}) {
  return {
    Accept: "application/json",
    ...NGROK_HEADERS,
    ...extra,
  };
}

function joinUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${p}`;
}

// timeout sin AbortController (más estable en RN/iOS datos)
async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("TIMEOUT")), timeoutMs);
    promise
      .then((v) => {
        clearTimeout(t);
        resolve(v);
      })
      .catch((e) => {
        clearTimeout(t);
        reject(e);
      });
  });
}

async function fetchJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 25000
): Promise<T> {
  const url = joinUrl(path);

  const headers = buildHeaders((init.headers as any) ?? {});
  const doFetch = fetch(url, { ...init, headers });

  let res: Response;
  try {
    res = await withTimeout(doFetch, timeoutMs);
  } catch (e: any) {
    // TIMEOUT o error de red
    const msg =
      e?.message === "TIMEOUT"
        ? `Tiempo de espera agotado (${timeoutMs}ms). Revisa datos móviles/ngrok.`
        : `Falla de red. Revisa conexión/dominio. (${String(e?.message || e)})`;

    console.log("🌐 Network error:", { url, error: String(e?.message || e) });
    throw new Error(msg);
  }

  const ct = (res.headers.get("content-type") || "").toLowerCase();

  // Si no es JSON, leemos texto para diagnosticar (ngrok interstitial / html)
  if (!ct.includes("application/json")) {
    const text = await res.text().catch(() => "");
    const head = text.slice(0, 300);

    console.log("⚠️ Respuesta NO JSON:", {
      url,
      status: res.status,
      contentType: ct,
      head,
    });

    // Mensaje más útil (para que NO sea “something went wrong”)
    // Detectores típicos de ngrok
    const looksLikeNgrok =
      head.toLowerCase().includes("ngrok") ||
      head.toLowerCase().includes("you are about to visit") ||
      head.toLowerCase().includes("err_ngrok");

    if (looksLikeNgrok) {
      throw new Error(
        `Ngrok respondió HTML (interstitial) en vez de JSON. Abre la URL en Safari/Chrome con DATOS y acepta la advertencia, o usa Cloudflare Tunnel/hosting. (HTTP ${res.status})`
      );
    }

    throw new Error(
      `Respuesta no-JSON desde servidor (HTTP ${res.status}). content-type=${ct || "?"}.`
    );
  }

  // JSON
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    console.log("❌ Error API:", { url, status: res.status, data });
    throw new Error((data as any)?.detail || `HTTP ${res.status}`);
  }

  return data as T;
}

// Helper para headers con token
async function authHeaders(extra: Record<string, string> = {}) {
  const token = await getToken();
  if (!token) throw new Error("No hay token de autenticación");
  return buildHeaders({
    Authorization: `Bearer ${token}`,
    ...extra,
  });
}

// ==========================
// AUTH
// ==========================

export async function loginBackend(
  user_code: string,
  password: string
): Promise<LoginBackendResponse> {
  return fetchJson<LoginBackendResponse>(
    "/api/v1/auth/login",
    {
      method: "POST",
      headers: buildHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ user_code, password }),
    },
    25000
  );
}

// ==========================
// USUARIOS (ADMIN)
// ==========================

export interface CreateUserPayload {
  user_code: string;
  name: string;
  password: string;
  role: UserRole;
}

export async function getUsersApi(): Promise<AuthUser[]> {
  const headers = await authHeaders();
  return fetchJson<AuthUser[]>("/api/v1/users", { headers });
}

export async function createUserApi(payload: CreateUserPayload): Promise<AuthUser> {
  const headers = await authHeaders({ "Content-Type": "application/json" });
  return fetchJson<AuthUser>("/api/v1/users", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
}

export async function updateUserRoleApi(
  userId: number,
  role: UserRole
): Promise<AuthUser> {
  const headers = await authHeaders({ "Content-Type": "application/json" });
  return fetchJson<AuthUser>(`/api/v1/users/${userId}/role`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ role }),
  });
}

export interface UpdateUserConfigPayload {
  overspeed_limit_kmh: number;
}

export async function updateUserConfigApi(
  userId: number,
  payload: UpdateUserConfigPayload
): Promise<AuthUser> {
  const headers = await authHeaders({ "Content-Type": "application/json" });
  return fetchJson<AuthUser>(`/api/v1/users/${userId}/config`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(payload),
  });
}

export async function deleteUserApi(userId: number): Promise<void> {
  const headers = await authHeaders();
  await fetchJson(`/api/v1/users/${userId}`, { method: "DELETE", headers });
}

// ==========================
// TRIPS (VIAJES)
// ==========================

export interface Trip {
  id: number;
  driver_id: number;
  driver_code: string;
  driver_name: string;
  truck_number: string | null;
  origin: string | null;
  destination: string | null;
  start_time: string;
  end_time: string | null;
  distance_km: number;
  avg_speed: number;
}

export interface TripCreatePayload {
  driver_id: number;
  driver_code: string;
  driver_name: string;
  truck_number?: string;
  origin?: string;
  destination?: string;
  start_time: string;
}

export interface TripFinishPayload {
  end_time: string;
  distance_km: number;
  avg_speed: number;
}

export async function createTripApi(payload: TripCreatePayload): Promise<Trip> {
  const headers = await authHeaders({ "Content-Type": "application/json" });
  return fetchJson<Trip>("/api/v1/trips", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
}

export async function finishTripApi(
  tripId: number,
  payload: TripFinishPayload
): Promise<Trip> {
  const headers = await authHeaders({ "Content-Type": "application/json" });
  return fetchJson<Trip>(`/api/v1/trips/${tripId}/finish`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
}

export async function getTripsApi(): Promise<Trip[]> {
  const headers = await authHeaders();
  return fetchJson<Trip[]>("/api/v1/trips", { headers });
}

export async function deleteTripApi(tripId: number): Promise<void> {
  const headers = await authHeaders();
  await fetchJson(`/api/v1/trips/${tripId}`, { method: "DELETE", headers });
}

// ==========================
// ALERTS (ALERTAS)
// ==========================

export interface AlertRowApi {
  id: number;
  trip_id: number;
  alert_type: string;
  latitude: number;
  longitude: number;
  speed: number | null;
  driver_user_id: number;
  driver_name: string;
  truck_number: string | null;
  timestamp: string;
}

export interface AlertCreatePayload {
  trip_id: number;
  alert_type: string;
  latitude: number;
  longitude: number;
  speed?: number;
  driver_user_id: number;
  driver_name: string;
  truck_number?: string;
  timestamp: string;
}

export async function createAlertApi(
  payload: AlertCreatePayload
): Promise<AlertRowApi> {
  const headers = await authHeaders({ "Content-Type": "application/json" });
  return fetchJson<AlertRowApi>("/api/v1/alerts", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
}

export async function getAlertsApi(): Promise<AlertRowApi[]> {
  const headers = await authHeaders();
  return fetchJson<AlertRowApi[]>("/api/v1/alerts", { headers });
}

