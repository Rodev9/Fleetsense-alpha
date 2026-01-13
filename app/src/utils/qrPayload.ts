import { TripReport } from "./reportHtml";

export function buildTripQrPayload(report: TripReport): string {
  const { trip } = report;

  const payload = {
    v: 1, // versión del formato
    type: "trip",
    id: trip.id,
    driver: trip.driver_name,
    driverCode: trip.driver_code,
    truck: trip.truck_number,
    origin: trip.origin,
    destination: trip.destination,
    start_time: trip.start_time,
    end_time: trip.end_time,
  };

  return JSON.stringify(payload);
}
