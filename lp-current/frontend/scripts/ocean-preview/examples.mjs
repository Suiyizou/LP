import { readFileSync } from "node:fs";
import { carrierReplay } from "./carrier-replay.mjs";
import { withOceanRoute } from "../../src/features/shipments/ocean/ocean-route.mjs";

function example(planned) {
  const route = [
    {mode:"SEA", sequence:1, loadPort:"YANTIAN", dischargePort:"BUSAN", vesselName:"DEMO PEARL", voyage:"012N",
      estimatedDeparture:"2026-11-02T06:00", estimatedArrival:"2026-11-06T10:20"},
    {mode:"SEA", sequence:2, loadPort:"BUSAN", dischargePort:"LONG BEACH", vesselName:"DEMO PACIFIC", voyage:"041E",
      estimatedDeparture:"2026-11-08T09:00", estimatedArrival:"2026-11-23T08:00"}
  ];
  if (!planned) {
    Object.assign(route[0],{actualDeparture:"2026-11-02T07:45",actualArrival:"2026-11-06T12:05"});
    Object.assign(route[1],{actualDeparture:"2026-11-08T13:00",actualArrival:"2026-11-24T06:38"});
  }
  const containers = [1,2,3].map(i => {
    const milestones = [{name:"重箱进场",occurredAt:"2026-10-30T15:10",location:"YANTIAN"}];
    if (!planned) {
      milestones.unshift({name:"卸船", occurredAt:"2026-11-24T14:30",location:"LONG BEACH"});
      if (i < 3) milestones.unshift({name:"提重箱",occurredAt:"2026-11-25T09:40",location:"LONG BEACH"});
    }
    const current = milestones[0];
    return {number:"TEST00000" + (planned ? "2" : "1") + i,type:"40HC",milestones,latestEvent:current.name,
      currentLocation:current.location,latestEventTime:current.occurredAt};
  });
  return withOceanRoute({
    tracking:{number:planned ? "SIM0002" : "SIM0001",carrier:"DEMO",type:"BILLOFLADING"},
    provider:{code:"DEMO"}, routingLegs:route, containers,
    summary:{latestEvent:containers[0].milestones[0],containerCount:{declared:containers.length}}
  });
}

export function samples() {
  const records = JSON.parse(readFileSync(new URL("replay.json",import.meta.url),"utf8"));
  return { replay:records.map(carrierReplay), simulated:[example(false),example(true)] };
}
