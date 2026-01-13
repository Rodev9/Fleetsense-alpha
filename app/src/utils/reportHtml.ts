import type { TripReport as DbTripReport } from "../db/database";
export type TripReport = DbTripReport;

export function buildTripReportHtml(report: TripReport): string {
  const { trip, points, alerts } = report;

  const formatDateTime = (iso: string | null) => {
    if (!iso) return "—";
    const d = new Date(iso);
    return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
  };

  // =======================
  // Construir mapa de ruta (SVG)
  // =======================

  let routeSvgHtml = "<p>No hay suficientes puntos GPS para mapa.</p>";

  if (points.length >= 2) {
    const lats = points.map((p) => p.latitude);
    const lons = points.map((p) => p.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);

    const width = 320;
    const height = 220;
    const padding = 20;

    const proj = (lat: number, lon: number) => {
      const x =
        padding +
        ((lon - minLon) / (maxLon - minLon || 1)) *
          (width - 2 * padding);
      const y =
        padding +
        (1 - (lat - minLat) / (maxLat - minLat || 1)) *
          (height - 2 * padding);
      return { x, y };
    };

    const polylinePoints = points
      .map((p) => {
        const { x, y } = proj(p.latitude, p.longitude);
        return `${x},${y}`;
      })
      .join(" ");

    const speedAlerts = alerts.filter((a) => a.alert_type === "speed");
    const stopAlerts = alerts.filter((a) => a.alert_type === "stop");

    const speedDots = speedAlerts
      .map((a) => {
        const { x, y } = proj(a.latitude, a.longitude);
        return `<circle cx="${x}" cy="${y}" r="4" class="speed-dot" />`;
      })
      .join("");

    const stopDots = stopAlerts
      .map((a) => {
        const { x, y } = proj(a.latitude, a.longitude);
        return `<circle cx="${x}" cy="${y}" r="4" class="stop-dot" />`;
      })
      .join("");

    routeSvgHtml = `
      <svg viewBox="0 0 ${width} ${height}" class="route-map">
        <rect x="0" y="0" width="${width}" height="${height}" class="route-bg" />
        <polyline points="${polylinePoints}" class="route-line" />
        ${speedDots}
        ${stopDots}
      </svg>
      <div class="legend">
        <span class="legend-item">
          <span class="legend-color speed"></span> Exceso de velocidad
        </span>
        <span class="legend-item">
          <span class="legend-color stop"></span> Parada prolongada
        </span>
      </div>
    `;
  }

  // =======================
  // Picos de velocidad
  // =======================

  type SpeedSample = {
    idx: number;
    speedKmh: number;
    timestamp: string;
    latitude: number;
    longitude: number;
  };

  const speedSamples: SpeedSample[] = points.map((p, idx) => ({
    idx,
    speedKmh:
      typeof p.speed === "number" ? p.speed * 3.6 : 0,
    timestamp: p.timestamp,
    latitude: p.latitude,
    longitude: p.longitude,
  }));

  const topSpeeds = speedSamples
    .filter((s) => s.speedKmh > 0)
    .sort((a, b) => b.speedKmh - a.speedKmh)
    .slice(0, 5);

  const speedPeaksRows =
    topSpeeds.length === 0
      ? `<tr><td colspan="5">Sin datos de velocidad suficientes.</td></tr>`
      : topSpeeds
          .map((s, i) => {
            const d = new Date(s.timestamp);
            const timeStr = `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
            return `
              <tr>
                <td>${i + 1}</td>
                <td>${s.speedKmh.toFixed(1)} km/h</td>
                <td>${timeStr}</td>
                <td>${s.latitude.toFixed(5)}</td>
                <td>${s.longitude.toFixed(5)}</td>
              </tr>
            `;
          })
          .join("");

  // =======================
  // Tabla de puntos GPS (detalle)
  // =======================

  const pointsRows =
    points.length === 0
      ? `<tr><td colspan="5">Sin puntos GPS registrados.</td></tr>`
      : points
          .map((p, index) => {
            const d = new Date(p.timestamp);
            const timeStr = `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
            const speedKmh =
              typeof p.speed === "number" ? (p.speed * 3.6).toFixed(1) : "0.0";
            return `
              <tr>
                <td>${index + 1}</td>
                <td>${timeStr}</td>
                <td>${p.latitude.toFixed(5)}</td>
                <td>${p.longitude.toFixed(5)}</td>
                <td>${speedKmh}</td>
              </tr>
            `;
          })
          .join("");

  // =======================
  // HTML completo
  // =======================

  return `
  <html>
    <head>
      <meta charset="utf-8" />
      <title>Reporte de viaje #${trip.id}</title>
      <style>
        body {
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          margin: 0;
          padding: 0;
          background-color: #f0f2f5;
          color: #333;
        }
        .page {
          padding: 24px 32px;
        }
        .header-bar {
          background: linear-gradient(90deg, #0d47a1, #1976d2);
          color: #fff;
          padding: 16px 24px;
          border-radius: 0 0 16px 16px;
          margin: -24px -32px 24px -32px;
        }
        .header-title {
          font-size: 24px;
          font-weight: 700;
          margin: 0;
        }
        .header-sub {
          font-size: 13px;
          margin-top: 4px;
          opacity: 0.9;
        }
        .badge {
          display: inline-block;
          background: rgba(255,255,255,0.15);
          padding: 4px 10px;
          border-radius: 999px;
          font-size: 11px;
          margin-top: 8px;
        }
        .cards-row {
          display: flex;
          flex-wrap: wrap;
          gap: 16px;
          margin-bottom: 16px;
        }
        .card {
          background: #ffffff;
          border-radius: 12px;
          padding: 16px 18px;
          box-shadow: 0 2px 6px rgba(0,0,0,0.08);
          flex: 1;
          min-width: 230px;
        }
        h2 {
          font-size: 16px;
          margin: 0 0 8px;
        }
        .info-row {
          font-size: 13px;
          margin-bottom: 4px;
        }
        .label {
          font-weight: 600;
        }
        .value {
          font-weight: 400;
        }
        .route-card {
          margin-top: 12px;
        }
        .route-map {
          width: 100%;
          max-width: 360px;
          height: auto;
          border-radius: 8px;
          border: 1px solid #ddd;
          background-color: #e3f2fd;
        }
        .route-bg {
          fill: #e3f2fd;
        }
        .route-line {
          fill: none;
          stroke: #0d47a1;
          stroke-width: 2.5;
        }
        .speed-dot {
          fill: #ef6c00;
          stroke: #fff;
          stroke-width: 1.2;
        }
        .stop-dot {
          fill: #c62828;
          stroke: #fff;
          stroke-width: 1.2;
        }
        .legend {
          margin-top: 6px;
          font-size: 11px;
        }
        .legend-item {
          margin-right: 12px;
          display: inline-flex;
          align-items: center;
        }
        .legend-color {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          display: inline-block;
          margin-right: 4px;
        }
        .legend-color.speed {
          background-color: #ef6c00;
        }
        .legend-color.stop {
          background-color: #c62828;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          font-size: 11px;
        }
        th, td {
          border: 1px solid #ddd;
          padding: 5px 6px;
          text-align: left;
        }
        th {
          background-color: #1976d2;
          color: #fff;
        }
        tr:nth-child(even) {
          background-color: #f9f9f9;
        }
        .footer {
          margin-top: 12px;
          font-size: 10px;
          color: #777;
          text-align: right;
        }
      </style>
    </head>
    <body>
      <div class="page">
        <div class="header-bar">
          <div class="header-title">Reporte de viaje #${trip.id}</div>
          <div class="header-sub">FleetSense · Monitoreo y trazabilidad de flotillas</div>
          <div class="badge">Documento generado automáticamente · ${new Date().toLocaleString()}</div>
        </div>

        <div class="cards-row">
          <div class="card">
            <h2>Datos del viaje</h2>
            <div class="info-row">
              <span class="label">Chofer:</span>
              <span class="value"> ${trip.driver_name} (ID: ${
    trip.driver_code || "—"
  })</span>
            </div>
            <div class="info-row">
              <span class="label">Camión:</span>
              <span class="value"> ${trip.truck_number || "—"}</span>
            </div>
            <div class="info-row">
              <span class="label">Origen:</span>
              <span class="value"> ${trip.origin || "—"}</span>
            </div>
            <div class="info-row">
              <span class="label">Destino:</span>
              <span class="value"> ${trip.destination || "—"}</span>
            </div>
          </div>

          <div class="card">
            <h2>Resumen operativo</h2>
            <div class="info-row">
              <span class="label">Inicio:</span>
              <span class="value"> ${formatDateTime(trip.start_time)}</span>
            </div>
            <div class="info-row">
              <span class="label">Fin:</span>
              <span class="value"> ${formatDateTime(trip.end_time)}</span>
            </div>
            <div class="info-row">
              <span class="label">Distancia total:</span>
              <span class="value"> ${trip.distance_km.toFixed(2)} km</span>
            </div>
            <div class="info-row">
              <span class="label">Velocidad promedio:</span>
              <span class="value"> ${trip.avg_speed.toFixed(2)} km/h</span>
            </div>
            <div class="info-row">
              <span class="label">Puntos GPS registrados:</span>
              <span class="value"> ${points.length}</span>
            </div>
            <div class="info-row">
              <span class="label">Alertas registradas:</span>
              <span class="value"> ${alerts.length}</span>
            </div>
          </div>
        </div>

        <div class="card route-card">
          <h2>Mapa de ruta</h2>
          ${routeSvgHtml}
        </div>

        <div class="card">
          <h2>Picos de velocidad</h2>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Velocidad</th>
                <th>Fecha / hora</th>
                <th>Latitud</th>
                <th>Longitud</th>
              </tr>
            </thead>
            <tbody>
              ${speedPeaksRows}
            </tbody>
          </table>
        </div>

        <div class="card">
          <h2>Detalle de puntos GPS</h2>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Fecha / hora</th>
                <th>Latitud</th>
                <th>Longitud</th>
                <th>Vel. (km/h)</th>
              </tr>
            </thead>
            <tbody>
              ${pointsRows}
            </tbody>
          </table>
        </div>

        <div class="footer">
          FleetSense · Uso interno · Este documento resume información registrada automáticamente desde la app de chofer.
        </div>
      </div>
    </body>
  </html>
  `;
}
