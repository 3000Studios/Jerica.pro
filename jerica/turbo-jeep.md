# Turbo Jeep

**Status: PLAYABLE (JC-BUILD T2)** — built in `game/jeep.js`, parked by Jerica
Tower / the plaza in District 1. Press E / tap USE beside it to drive:
W/S throttle, A/D steer, Shift = turbo, Space = handbrake, E to hop out.
The plaza checkpoint race starts with R (or the 🏁 button) near the start ring.

The Turbo Jeep is the signature vehicle of Jerica's City (V12).

## Spec (per the V12 spec) — as built

- Classic open-top Jeep — procedural tub + hood, windshield, NO roof
- Roll bars — twin hoops + spines over the seats
- Off-road tires — oversized knobbly tires on steer/spin pivots + rear spare
- Speaker wall — behind the bench, 4 glowing speaker cones
- Turbo — Shift boost (20 m/s vs 13), exhaust flame, SFX hook

## Notes

- The Turbo Jeep is the first vehicle to build (see `ARCHITECTURE-PLAN.md` §5:
  "Vehicles: Turbo Jeep first (signature), then roster scale-up").
- Jadon precedent: the vehicle registry in `lib/jadon/jadon-rides.js`
  (`vehicles[]` + `registerVehicle`) — the Jerica port generalizes that registry.
- Vehicle geometry is procedural-first, following `lib/city/city-car.js`
  (`makeCar`, `stepCar`) in jadon.pro. No 3D model file exists for the Jeep.
