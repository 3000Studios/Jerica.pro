# Turbo Jeep

**Status: STUB — NOT YET PLAYABLE**

The Turbo Jeep is the signature vehicle of Jerica's City (V12). This document is a
design stub only: no vehicle model, handling or playable content exists yet.

## Planned spec (per the V12 spec)

- Classic open-top Jeep
- Roll bars
- Off-road tires
- Speaker wall
- Turbo

## Notes

- The Turbo Jeep is the first vehicle to build (see `ARCHITECTURE-PLAN.md` §5:
  "Vehicles: Turbo Jeep first (signature), then roster scale-up").
- Jadon precedent: the vehicle registry in `lib/jadon/jadon-rides.js`
  (`vehicles[]` + `registerVehicle`) — the Jerica port generalizes that registry.
- Vehicle geometry is procedural-first, following `lib/city/city-car.js`
  (`makeCar`, `stepCar`) in jadon.pro. No 3D model file exists for the Jeep.
