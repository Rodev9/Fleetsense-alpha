# main.py
from datetime import datetime, timedelta, timezone
from typing import Optional, List

import hashlib
import os

import jwt
from fastapi import FastAPI, Depends, HTTPException, status, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlmodel import SQLModel, Field, Session, create_engine, select


DATABASE_URL = "sqlite:///./fleetsense_server.db"
engine = create_engine(DATABASE_URL, echo=False)

# ==========================
# CONFIGURACIÓN JWT (ENV)
# ==========================

SECRET_KEY = os.getenv(
    "SECRET_KEY",
    "dev-secret-key-change-in-prod"
)

ALGORITHM = os.getenv(
    "JWT_ALGORITHM",
    "HS256"
)

ACCESS_TOKEN_EXPIRE_HOURS = int(
    os.getenv("ACCESS_TOKEN_EXPIRE_HOURS", "8")
)


app = FastAPI(title="Fleetsense API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ==========================
# ZONA HORARIA (CDMX, UTC-6 FIJO)
# ==========================

CDMX_TZ = timezone(timedelta(hours=-6))

def to_cdmx(dt: Optional[datetime]) -> str:
   
    if dt is None:
        return "—"

    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)

    local = dt.astimezone(CDMX_TZ)
    return local.strftime("%Y-%m-%d %H:%M:%S")


def bytes_to_hex(b: bytes) -> str:
    return b.hex()

def hash_password(plain: str) -> str:
    salt_bytes = os.urandom(16)
    salt = bytes_to_hex(salt_bytes)
    digest = hashlib.sha256(f"{salt}:{plain}".encode("utf-8")).hexdigest()
    return f"{salt}${digest}"

def verify_password(plain: str, stored: str) -> bool:
    parts = stored.split("$")
    if len(parts) == 2:
        salt, hash_saved = parts
        digest = hashlib.sha256(f"{salt}:{plain}".encode("utf-8")).hexdigest()
        return digest == hash_saved
    return plain == stored

# ==========================
# MODELOS SQLMODEL
# ==========================

class UserBase(SQLModel):
    user_code: str = Field(index=True)
    name: str
    role: str = Field(default="driver")
    overspeed_limit_kmh: float = Field(default=100.0)

class User(UserBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    hashed_password: str

class UserCreate(SQLModel):
    user_code: str
    name: str
    password: str
    role: str = "driver"
    overspeed_limit_kmh: float = 100.0

class UserRead(SQLModel):
    id: int
    user_code: str
    name: str
    role: str
    overspeed_limit_kmh: float

class UserRoleUpdate(SQLModel):
    role: str

class UserConfigUpdate(SQLModel):
    overspeed_limit_kmh: float

class LoginRequest(SQLModel):
    user_code: str
    password: str

class TokenResponse(SQLModel):
    token: str
    user: UserRead

class TripBase(SQLModel):
    driver_id: int = Field(index=True)
    driver_code: str
    driver_name: str
    truck_number: Optional[str] = None
    origin: Optional[str] = None
    destination: Optional[str] = None
    start_time: datetime
    end_time: Optional[datetime] = None
    distance_km: float = 0.0
    avg_speed: float = 0.0

class Trip(TripBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)

class TripCreate(SQLModel):
    driver_id: int
    driver_code: str
    driver_name: str
    truck_number: Optional[str] = None
    origin: Optional[str] = None
    destination: Optional[str] = None
    start_time: datetime

class TripFinish(SQLModel):
    end_time: datetime
    distance_km: float
    avg_speed: float

class TripRead(SQLModel):
    id: int
    driver_id: int
    driver_code: str
    driver_name: str
    truck_number: Optional[str]
    origin: Optional[str]
    destination: Optional[str]
    start_time: datetime
    end_time: Optional[datetime]
    distance_km: float
    avg_speed: float

class AlertBase(SQLModel):
    trip_id: int = Field(index=True)
    alert_type: str  # 'gps' | 'speed' | 'stop' | 'harsh'
    latitude: float
    longitude: float
    speed: Optional[float] = None  # m/s
    driver_user_id: int
    driver_name: str
    truck_number: Optional[str] = None
    timestamp: datetime

class Alert(AlertBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)

class AlertCreate(SQLModel):
    trip_id: int
    alert_type: str
    latitude: float
    longitude: float
    speed: Optional[float] = None
    driver_user_id: int
    driver_name: str
    truck_number: Optional[str] = None
    timestamp: datetime

class AlertRead(SQLModel):
    id: int
    trip_id: int
    alert_type: str
    latitude: float
    longitude: float
    speed: Optional[float]
    driver_user_id: int
    driver_name: str
    truck_number: Optional[str]
    timestamp: datetime

# ==========================
# DB & SESIÓN
# ==========================

def create_db_and_tables():
    SQLModel.metadata.create_all(engine)

def ensure_overspeed_column():
    with engine.connect() as conn:
        result = conn.exec_driver_sql("PRAGMA table_info('user')")
        cols = [row[1] for row in result]
        if "overspeed_limit_kmh" not in cols:
            conn.exec_driver_sql(
                "ALTER TABLE 'user' "
                "ADD COLUMN overspeed_limit_kmh FLOAT DEFAULT 100.0"
            )

def get_session():
    with Session(engine) as session:
        yield session

# ==========================
# JWT Y AUTH
# ==========================

def create_access_token(user: User) -> str:
    payload = {
        "sub": str(user.id),
        "user_code": user.user_code,
        "role": user.role,
        "exp": datetime.utcnow() + timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS),
    }
    token = jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)
    return token

async def get_current_user(
    authorization: str = Header(...),
    session: Session = Depends(get_session),
) -> User:
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Falta token Bearer en Authorization",
        )

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token inválido o expirado",
        )

    user_id = payload.get("sub")
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token sin usuario",
        )

    user = session.get(User, int(user_id))
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario no encontrado",
        )

    return user

async def get_current_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Se requiere rol de administrador",
        )
    return user

# ==========================
# ARRANQUE DEL SERVIDOR
# ==========================

@app.on_event("startup")
def on_startup():
    create_db_and_tables()
    ensure_overspeed_column()
    with Session(engine) as session:
        statement = select(User).where(User.user_code == "ADMIN")
        result = session.exec(statement).first()
        if not result:
            admin = User(
                user_code="ADMIN",
                name="Administrador General",
                role="admin",
                hashed_password=hash_password("admin123"),
                overspeed_limit_kmh=100.0,
            )
            session.add(admin)
            session.commit()

# ==========================
# HELPERS DE REPORTE HTML
# ==========================

def clamp_speed_kmh(speed_ms: Optional[float]) -> float:
    if speed_ms is None:
        return 0.0
    kmh = speed_ms * 3.6
    return kmh if kmh > 0 else 0.0

def build_trip_report_html_py(trip: Trip, alerts: List[Alert]) -> str:
    """
    Reporte de viaje:
    - Ruta se dibuja con todos los puntos (gps/speed/stop/harsh) que tengan lat/lon
    - Picos de velocidad usa gps + speed (top 5)
    - Detalle de alertas limitado para que no explote por muchos gps pings
    """

    alerts_sorted = sorted(
        [a for a in alerts if a.latitude is not None and a.longitude is not None],
        key=lambda a: a.timestamp or datetime.now(timezone.utc),
    )

    # ===== MAPA (svg) =====
    route_svg_html = "<p>No hay suficientes puntos GPS para mapa.</p>"

    if len(alerts_sorted) >= 2:
        lats = [a.latitude for a in alerts_sorted]
        lons = [a.longitude for a in alerts_sorted]

        min_lat, max_lat = min(lats), max(lats)
        min_lon, max_lon = min(lons), max(lons)

        width, height, padding = 340, 230, 18

        def proj(lat: float, lon: float) -> tuple[float, float]:
            dx = max_lon - min_lon or 1
            dy = max_lat - min_lat or 1
            x = padding + (lon - min_lon) / dx * (width - 2 * padding)
            y = padding + (1 - (lat - min_lat) / dy) * (height - 2 * padding)
            return x, y

        polyline_points = " ".join(
            f"{proj(a.latitude, a.longitude)[0]},{proj(a.latitude, a.longitude)[1]}"
            for a in alerts_sorted
        )

        start = alerts_sorted[0]
        end = alerts_sorted[-1]
        sx, sy = proj(start.latitude, start.longitude)
        ex, ey = proj(end.latitude, end.longitude)

        gps_dots = "".join(
            f'<circle cx="{proj(a.latitude, a.longitude)[0]}" '
            f'cy="{proj(a.latitude, a.longitude)[1]}" r="2.5" class="gps-dot" />'
            for a in alerts_sorted
            if a.alert_type == "gps"
        )

        speed_dots = "".join(
            f'<circle cx="{proj(a.latitude, a.longitude)[0]}" '
            f'cy="{proj(a.latitude, a.longitude)[1]}" r="4" class="speed-dot" />'
            for a in alerts_sorted
            if a.alert_type == "speed"
        )

        stop_dots = "".join(
            f'<circle cx="{proj(a.latitude, a.longitude)[0]}" '
            f'cy="{proj(a.latitude, a.longitude)[1]}" r="4" class="stop-dot" />'
            for a in alerts_sorted
            if a.alert_type == "stop"
        )

        harsh_dots = "".join(
            f'<circle cx="{proj(a.latitude, a.longitude)[0]}" '
            f'cy="{proj(a.latitude, a.longitude)[1]}" r="4" class="harsh-dot" />'
            for a in alerts_sorted
            if a.alert_type == "harsh"
        )

        route_svg_html = f"""
        <svg viewBox="0 0 {width} {height}" class="route-map">
          <rect x="0" y="0" width="{width}" height="{height}" class="route-bg" />
          <polyline points="{polyline_points}" class="route-line" />
          {gps_dots}
          {speed_dots}
          {stop_dots}
          {harsh_dots}
          <circle cx="{sx}" cy="{sy}" r="6" class="start-dot" />
          <circle cx="{ex}" cy="{ey}" r="6" class="end-dot" />
        </svg>

        <div class="legend">
          <span class="legend-item"><span class="legend-color start"></span> Inicio</span>
          <span class="legend-item"><span class="legend-color end"></span> Fin</span>
          <span class="legend-item"><span class="legend-color gps"></span> GPS</span>
          <span class="legend-item"><span class="legend-color speed"></span> Exceso velocidad</span>
          <span class="legend-item"><span class="legend-color stop"></span> Parada</span>
          <span class="legend-item"><span class="legend-color harsh"></span> Maniobra brusca</span>
        </div>
        """

    # ===== PICOS DE VELOCIDAD (gps + speed) =====
    speed_alerts = [
        a for a in alerts_sorted
        if a.alert_type in ("gps", "speed") and clamp_speed_kmh(a.speed) > 0
    ]
    speed_alerts.sort(key=lambda a: clamp_speed_kmh(a.speed), reverse=True)
    speed_alerts = speed_alerts[:5]

    if speed_alerts:
        peaks_rows = "".join(
            f"""
            <tr>
              <td>{i+1}</td>
              <td>{clamp_speed_kmh(a.speed):.1f} km/h</td>
              <td>{to_cdmx(a.timestamp)}</td>
              <td>{a.latitude:.5f}</td>
              <td>{a.longitude:.5f}</td>
            </tr>
            """
            for i, a in enumerate(speed_alerts)
        )
    else:
        peaks_rows = '<tr><td colspan="5">Sin datos de velocidad suficientes.</td></tr>'

    # ===== TABLA DETALLE ALERTAS (limitada) =====
    max_rows = 200
    shown = alerts_sorted[:max_rows]

    if shown:
        alerts_rows = "".join(
            f"""
            <tr>
              <td>{i+1}</td>
              <td>{a.alert_type}</td>
              <td>{to_cdmx(a.timestamp)}</td>
              <td>{a.latitude:.5f}</td>
              <td>{a.longitude:.5f}</td>
              <td>{clamp_speed_kmh(a.speed):.1f}</td>
            </tr>
            """
            for i, a in enumerate(shown)
        )
    else:
        alerts_rows = '<tr><td colspan="6">Sin alertas registradas.</td></tr>'

    extra_note = ""
    if len(alerts_sorted) > max_rows:
        extra_note = f"<div style='font-size:11px;color:#666;margin-top:6px;'>Mostrando {max_rows} de {len(alerts_sorted)} alertas (incluye GPS).</div>"

    now_str = to_cdmx(datetime.utcnow())

    html = f"""
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Reporte de viaje #{trip.id}</title>
        <style>
          body {{ font-family: system-ui; margin:0; background:#f0f2f5; color:#111; }}
          .page {{ padding: 24px 32px; }}
          .header-bar {{ background: linear-gradient(90deg,#0d47a1,#1976d2); color:#fff; padding:16px 24px; border-radius:0 0 16px 16px; margin:-24px -32px 24px; }}
          .badge{{ display:inline-block; background: rgba(255,255,255,.15); padding:4px 10px; border-radius:999px; font-size:11px; margin-top:8px;}}
          .cards-row{{ display:flex; flex-wrap:wrap; gap:16px; margin-bottom:16px; }}
          .card{{ background:#fff; border-radius:12px; padding:16px 18px; box-shadow:0 2px 6px rgba(0,0,0,.08); flex:1; min-width:230px; margin-bottom:16px;}}
          h2{{ font-size:16px; margin:0 0 8px; }}
          .info-row{{ font-size:13px; margin-bottom:4px; }}
          .label{{ font-weight:600; }}
          .route-map{{ width:100%; max-width:380px; height:auto; border-radius:8px; border:1px solid #ddd; background:#e3f2fd;}}
          .route-bg{{ fill:#e3f2fd; }}
          .route-line{{ fill:none; stroke:#0d47a1; stroke-width:2.5; }}
          .gps-dot{{ fill:#607d8b; opacity:0.65; }}
          .speed-dot{{ fill:#ef6c00; stroke:#fff; stroke-width:1.2; }}
          .stop-dot{{ fill:#c62828; stroke:#fff; stroke-width:1.2; }}
          .harsh-dot{{ fill:#5e35b1; stroke:#fff; stroke-width:1.2; }}
          .start-dot{{ fill:#00c853; stroke:#fff; stroke-width:1.2; }}
          .end-dot{{ fill:#d500f9; stroke:#fff; stroke-width:1.2; }}
          table{{ width:100%; border-collapse:collapse; font-size:11px; }}
          th,td{{ border:1px solid #ddd; padding:5px 6px; text-align:left; }}
          th{{ background:#1976d2; color:#fff; }}
          tr:nth-child(even){{ background:#f9f9f9; }}
          .legend{{ margin-top:6px; font-size:11px; }}
          .legend-item{{ margin-right:12px; display:inline-flex; align-items:center; }}
          .legend-color{{ width:10px; height:10px; border-radius:50%; display:inline-block; margin-right:4px; }}
          .legend-color.start{{ background:#00c853; }}
          .legend-color.end{{ background:#d500f9; }}
          .legend-color.gps{{ background:#607d8b; }}
          .legend-color.speed{{ background:#ef6c00; }}
          .legend-color.stop{{ background:#c62828; }}
          .legend-color.harsh{{ background:#5e35b1; }}
          .footer{{ margin-top:12px; font-size:10px; color:#777; text-align:right; }}
        </style>
      </head>
      <body>
        <div class="page">
          <div class="header-bar">
            <div style="font-size:24px;font-weight:700;">Reporte de viaje #{trip.id}</div>
            <div style="font-size:13px;opacity:.9;">FleetSense · Monitoreo y trazabilidad de flotillas</div>
            <div class="badge">Documento generado automáticamente · {now_str}</div>
          </div>

          <div class="cards-row">
            <div class="card">
              <h2>Datos del viaje</h2>
              <div class="info-row"><span class="label">Chofer:</span> {trip.driver_name} (ID: {trip.driver_code or "—"})</div>
              <div class="info-row"><span class="label">Camión:</span> {trip.truck_number or "—"}</div>
              <div class="info-row"><span class="label">Origen:</span> {trip.origin or "—"}</div>
              <div class="info-row"><span class="label">Destino:</span> {trip.destination or "—"}</div>
            </div>

            <div class="card">
              <h2>Resumen operativo</h2>
              <div class="info-row"><span class="label">Inicio:</span> {to_cdmx(trip.start_time)}</div>
              <div class="info-row"><span class="label">Fin:</span> {to_cdmx(trip.end_time)}</div>
              <div class="info-row"><span class="label">Distancia total:</span> {trip.distance_km:.2f} km</div>
              <div class="info-row"><span class="label">Velocidad promedio:</span> {trip.avg_speed:.2f} km/h</div>
              <div class="info-row"><span class="label">Alertas registradas:</span> {len(alerts)}</div>
            </div>
          </div>

          <div class="card">
            <h2>Mapa de ruta (basado en alertas/GPS)</h2>
            {route_svg_html}
          </div>

          <div class="card">
            <h2>Picos de velocidad</h2>
            <table>
              <thead>
                <tr><th>#</th><th>Velocidad</th><th>Fecha / hora</th><th>Latitud</th><th>Longitud</th></tr>
              </thead>
              <tbody>{peaks_rows}</tbody>
            </table>
          </div>

          <div class="card">
            <h2>Detalle de alertas</h2>
            <table>
              <thead>
                <tr><th>#</th><th>Tipo</th><th>Fecha / hora</th><th>Latitud</th><th>Longitud</th><th>Vel. (km/h)</th></tr>
              </thead>
              <tbody>{alerts_rows}</tbody>
            </table>
            {extra_note}
          </div>

          <div class="footer">FleetSense · Uso interno · Reporte generado desde el backend.</div>
        </div>
      </body>
    </html>
    """
    return html

# ==========================
# ENDPOINTS
# ==========================

@app.get("/")
def read_root():
    return {"message": "Fleetsense API funcionando"}

@app.post("/api/v1/auth/login", response_model=TokenResponse)
def login(data: LoginRequest, session: Session = Depends(get_session)):
    statement = select(User).where(User.user_code == data.user_code)
    user = session.exec(statement).first()

    if not user or not verify_password(data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario o contraseña incorrectos",
        )

    token = create_access_token(user)
    user_read = UserRead(
        id=user.id,
        user_code=user.user_code,
        name=user.name,
        role=user.role,
        overspeed_limit_kmh=user.overspeed_limit_kmh,
    )
    return TokenResponse(token=token, user=user_read)

@app.get("/api/v1/users", response_model=List[UserRead])
def list_users(
    _: User = Depends(get_current_admin),
    session: Session = Depends(get_session),
):
    statement = select(User).order_by(User.name)
    users = session.exec(statement).all()
    return [
        UserRead(
            id=u.id,
            user_code=u.user_code,
            name=u.name,
            role=u.role,
            overspeed_limit_kmh=u.overspeed_limit_kmh,
        )
        for u in users
    ]

@app.post("/api/v1/users", response_model=UserRead, status_code=201)
def create_user(
    data: UserCreate,
    _: User = Depends(get_current_admin),
    session: Session = Depends(get_session),
):
    exists_stmt = select(User).where(User.user_code == data.user_code)
    if session.exec(exists_stmt).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="user_code ya existe",
        )

    hashed = hash_password(data.password)
    user = User(
        user_code=data.user_code,
        name=data.name,
        role=data.role,
        hashed_password=hashed,
        overspeed_limit_kmh=data.overspeed_limit_kmh,
    )
    session.add(user)
    session.commit()
    session.refresh(user)

    return UserRead(
        id=user.id,
        user_code=user.user_code,
        name=user.name,
        role=user.role,
        overspeed_limit_kmh=user.overspeed_limit_kmh,
    )

@app.patch("/api/v1/users/{user_id}/role", response_model=UserRead)
def update_user_role(
    user_id: int,
    data: UserRoleUpdate,
    _: User = Depends(get_current_admin),
    session: Session = Depends(get_session),
):
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado",
        )

    user.role = data.role
    session.add(user)
    session.commit()
    session.refresh(user)

    return UserRead(
        id=user.id,
        user_code=user.user_code,
        name=user.name,
        role=user.role,
        overspeed_limit_kmh=user.overspeed_limit_kmh,
    )

@app.delete("/api/v1/users/{user_id}", status_code=204)
def delete_user(
    user_id: int,
    _: User = Depends(get_current_admin),
    session: Session = Depends(get_session),
):
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado",
        )
    session.delete(user)
    session.commit()
    return

@app.patch("/api/v1/users/{user_id}/config", response_model=UserRead)
def update_user_config(
    user_id: int,
    data: UserConfigUpdate,
    _: User = Depends(get_current_admin),
    session: Session = Depends(get_session),
):
    user = session.get(User, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado",
        )

    user.overspeed_limit_kmh = data.overspeed_limit_kmh
    session.add(user)
    session.commit()
    session.refresh(user)

    return UserRead(
        id=user.id,
        user_code=user.user_code,
        name=user.name,
        role=user.role,
        overspeed_limit_kmh=user.overspeed_limit_kmh,
    )

@app.post("/api/v1/trips", response_model=TripRead, status_code=201)
def create_trip(
    data: TripCreate,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if current_user.role == "driver" and current_user.id != data.driver_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No puedes crear un viaje para otro chofer",
        )

    trip = Trip(
        driver_id=data.driver_id,
        driver_code=data.driver_code,
        driver_name=data.driver_name,
        truck_number=data.truck_number,
        origin=data.origin,
        destination=data.destination,
        start_time=data.start_time,
    )
    session.add(trip)
    session.commit()
    session.refresh(trip)

    return TripRead(
        id=trip.id,
        driver_id=trip.driver_id,
        driver_code=trip.driver_code,
        driver_name=trip.driver_name,
        truck_number=trip.truck_number,
        origin=trip.origin,
        destination=trip.destination,
        start_time=trip.start_time,
        end_time=trip.end_time,
        distance_km=trip.distance_km,
        avg_speed=trip.avg_speed,
    )

@app.post("/api/v1/trips/{trip_id}/finish", response_model=TripRead)
def finish_trip(
    trip_id: int,
    data: TripFinish,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    trip = session.get(Trip, trip_id)
    if not trip:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Viaje no encontrado",
        )

    if current_user.role == "driver" and current_user.id != trip.driver_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No puedes finalizar un viaje de otro chofer",
        )

    trip.end_time = data.end_time
    trip.distance_km = data.distance_km
    trip.avg_speed = data.avg_speed

    session.add(trip)
    session.commit()
    session.refresh(trip)

    return TripRead(
        id=trip.id,
        driver_id=trip.driver_id,
        driver_code=trip.driver_code,
        driver_name=trip.driver_name,
        truck_number=trip.truck_number,
        origin=trip.origin,
        destination=trip.destination,
        start_time=trip.start_time,
        end_time=trip.end_time,
        distance_km=trip.distance_km,
        avg_speed=trip.avg_speed,
    )

@app.get("/api/v1/trips", response_model=List[TripRead])
def list_trips(
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if current_user.role == "admin":
        statement = select(Trip).order_by(Trip.start_time.desc())
    else:
        statement = (
            select(Trip)
            .where(Trip.driver_id == current_user.id)
            .order_by(Trip.start_time.desc())
        )

    trips = session.exec(statement).all()
    return [
        TripRead(
            id=t.id,
            driver_id=t.driver_id,
            driver_code=t.driver_code,
            driver_name=t.driver_name,
            truck_number=t.truck_number,
            origin=t.origin,
            destination=t.destination,
            start_time=t.start_time,
            end_time=t.end_time,
            distance_km=t.distance_km,
            avg_speed=t.avg_speed,
        )
        for t in trips
    ]

@app.delete("/api/v1/trips/{trip_id}", status_code=204)
def delete_trip(
    trip_id: int,
    _: User = Depends(get_current_admin),
    session: Session = Depends(get_session),
):
    trip = session.get(Trip, trip_id)
    if not trip:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Viaje no encontrado",
        )

    alerts_stmt = select(Alert).where(Alert.trip_id == trip_id)
    alerts = session.exec(alerts_stmt).all()
    for a in alerts:
        session.delete(a)

    session.delete(trip)
    session.commit()
    return

@app.post("/api/v1/alerts", response_model=AlertRead, status_code=201)
def create_alert(
    data: AlertCreate,
    _: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    alert = Alert(
        trip_id=data.trip_id,
        alert_type=data.alert_type,
        latitude=data.latitude,
        longitude=data.longitude,
        speed=data.speed,
        driver_user_id=data.driver_user_id,
        driver_name=data.driver_name,
        truck_number=data.truck_number,
        timestamp=data.timestamp,
    )
    session.add(alert)
    session.commit()
    session.refresh(alert)

    return AlertRead(
        id=alert.id,
        trip_id=alert.trip_id,
        alert_type=alert.alert_type,
        latitude=alert.latitude,
        longitude=alert.longitude,
        speed=alert.speed,
        driver_user_id=alert.driver_user_id,
        driver_name=alert.driver_name,
        truck_number=alert.truck_number,
        timestamp=alert.timestamp,
    )

@app.get("/api/v1/alerts", response_model=List[AlertRead])
def list_alerts(
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if current_user.role == "admin":
        statement = select(Alert).order_by(Alert.timestamp.desc())
    else:
        statement = (
            select(Alert)
            .where(Alert.driver_user_id == current_user.id)
            .order_by(Alert.timestamp.desc())
        )

    alerts = session.exec(statement).all()
    return [
        AlertRead(
            id=a.id,
            trip_id=a.trip_id,
            alert_type=a.alert_type,
            latitude=a.latitude,
            longitude=a.longitude,
            speed=a.speed,
            driver_user_id=a.driver_user_id,
            driver_name=a.driver_name,
            truck_number=a.truck_number,
            timestamp=a.timestamp,
        )
        for a in alerts
    ]

@app.get("/api/v1/trips/{trip_id}/report-html")
def get_trip_report_html(
    trip_id: int,
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    trip = session.get(Trip, trip_id)
    if not trip:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Viaje no encontrado",
        )

    if current_user.role == "driver" and current_user.id != trip.driver_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No puedes ver el reporte de un viaje de otro chofer",
        )

    alerts_stmt = select(Alert).where(Alert.trip_id == trip_id)
    alerts = session.exec(alerts_stmt).all()

    html = build_trip_report_html_py(trip, alerts)
    return JSONResponse(content={"html": html})
