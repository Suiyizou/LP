// Fixtures added 2026-12-30 for the existing independent geometry oracle.
// The proof is a constructive layout or lower bound, never a solver result.
import { cloneDefaultContainers } from "../../src/services/localData.js";
function cargo(id,lengthCm,widthCm,heightCm,quantity=1,weightKg=30,flags={}) {
  return {id,name:id,type:"normal",lengthCm,widthCm,heightCm,quantity,weightKg,keepUpright:true,...flags};
}
function sample(id,title,cargos,proof,expect={boxes:1},gap=1,ids=["20gp"]) {
  const containers=cloneDefaultContainers().filter(c=>ids.includes(c.id));
  if(containers.length!==ids.length)throw Error(title);
  return {id,title,proof,expect,request:{cargos,containers,globalGapCm:gap,utilizationPercent:90,
    supportRatioPercent:80,nonStackSupportRatioPercent:98.5,optimizationGoal:"overall",
    accessSettings:{doorEnd:"max"},searchMode:"standard"}};
}
export const packingAcceptanceCases=[
  sample("01","Single carton",[cargo("one",100,80,70)],"Single smaller footprint"),
  sample("02","Two stacked crates",[cargo("stack",340,155,65,2)],"Two cannot share the floor, 130 cm stack clears the door"),
  sample("03","Rotate on the floor",[cargo("yaw",90,320,85)],"320 cm must lie along container length",{boxes:1,requireYaw:true}),
  sample("04","Two containers",[cargo("big",400,160,180,2)],"Two cannot share an axis and 360 cm exceeds height",{boxes:2}),
  sample("05","Heavy crate",[cargo("heavy",140,120,150,1,1300)],"One crate, below rated payload"),
  sample("06","Decimal precision",[cargo("decimal",55.125,44.375,31.625,3,12.345)],"Three fit in a row with clearance"),
  sample("07","No loading on top",[cargo("fragile",180,80,58,4,24,{nonStack:true,type:"nonstack"})],"Two rows of two"),
  sample("08","Door restricted height",[cargo("tall",115,90,330)],"Upright height exceeds inner height",{feasible:false,forbiddenCargoIds:["tall"]}),
  sample("09","Long cargo",[cargo("rail",800,90,120)],"800 cm exceeds both floor axes",{feasible:false,forbiddenCargoIds:["rail"]}),
  sample("10","Two types, zero gap",[cargo("a",98,85,60,4),cargo("b",55,43,58,4)],"Separate adjacent rows",{boxes:1},0),
  sample("11","Three types with clearance",[cargo("case",110,45,82,8,180),cargo("carton",60,40,35,30,12),cargo("glass",55,45,30,12,18,{type:"nonstack",nonStack:true})],"Four crates across, cartons in two layers, glass on floor"),
  sample("12","Three odd quantities",[cargo("p",81,43,70,3),cargo("q",77,44,63,5),cargo("r",58,39,55,7)],"At most five rows with three across"),
  sample("13","Container order",[cargo("x",124,66,39,2),cargo("y",110,60,70,4)],"Three rows fit either dry container",{boxes:1},1,["20gp","40gp"]),
  sample("14","Fixed upright twin loads",[cargo("machine",1010,180,180,2,9000,{noRotate:true,nonStack:true})],"1010 cm occupies more than half of floor length, width and height prevent pairing",{boxes:2},1,["40gp"])
];

