# FleetSense (Alpha)

FleetSense es una plataforma de monitoreo y análisis de flotillas enfocada en el
comportamiento del chofer, trazabilidad de viajes y generación de reportes.

Esta versión corresponde a una **alpha funcional**, probada en escenarios reales
con Expo Go y backend FastAPI.

---

## 🚀 Funcionalidades actuales

- Autenticación con JWT (roles: admin / driver)
- Inicio y cierre de viajes
- Registro de distancia y velocidad promedio
- Alertas de conducción (velocidad, paradas, eventos)
- Reportes PDF generados desde backend
- Mapa de ruta basado en puntos GPS
- Vista administrativa de viajes, usuarios y alertas
- Soporte para múltiples dispositivos (Expo Go)

---

## 🧱 Stack tecnológico

### Frontend
- Expo (React Native)
- TypeScript
- Expo Location
- Expo Print / Sharing
- AsyncStorage

### Backend
- Python 3
- FastAPI
- SQLModel
- SQLite
- JWT Authentication

---

## 📁 Estructura del repositorio

```txt
fleetsense/
├─ frontend/          # App móvil (Expo)
├─ backend/           # API FastAPI
├─ README.md
└─ .gitignore
