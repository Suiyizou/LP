const reasons = {
  invalidPayload: ['整柜额定载荷无效，请核实设备参数。', 'Invalid container payload. Verify equipment limits.'],
  supportLimit: ['底面支撑面积未达到要求。', 'Base support area is below the required minimum.'],
  duplicate: ['同一件货物被重复安排，请复核货位。', 'A piece has duplicate placements. Verify the load.'],
  orientation: ['摆放方向与禁止旋转或保持朝上的要求冲突。', 'Placement conflicts with a fixed or upright orientation.'],
  payload: ['整柜货物毛重超过额定载荷。', 'Total cargo weight exceeds the container payload.'],
  tightGap: [
    '货件实际间隔小于设置值，请核实包装外廓与操作余量。',
    'Actual spacing is less than requested. Check packing and handling clearance.',
  ],
  doorReserve: ['距门过近，未留够关门及加固空间。', 'Insufficient space for door closure and securing.'],
  jamb: [
    '落位贴近门柱且需横移，复核门框与货物间隙。',
    'Side shift near the door posts. Check clearance before positioning.',
  ],
  approach: ['门外直线作业空间尚未核实。', 'Confirm available straight approach outside the doors.'],
  staging: [
    '门外可用直线长度不足以容纳车身及伸出的货物或叉尖。',
    'Truck and load or fork tips exceed the available straight approach.',
  ],
  empty: ['还没有实际摆放记录。', 'No placed pieces.'],
  batch: [
    '单箱超过 3,000 件，需分区复核，未生成逐件顺序。',
    'Over 3,000 pieces. Review by zone. No sequence issued.',
  ],
  dimensions: ['箱体或门洞参数无效。', 'Invalid box or door dimensions.'],
  special: [
    '该箱型需要专用装卸方式，请单独制定作业方案。',
    'Special equipment requires a separate loading plan.',
  ],
  grouped: [
    '存在未拆分的计算分组，不能视为一次叉取。',
    'Unexpanded groups cannot be treated as individual lifts.',
  ],
  referenceDoor: [
    '门洞使用通用箱参考值，请核对实际净宽、净高。',
    'Check the reference door opening against the actual container.',
  ],
  unknownDoor: [
    '门洞未知，暂按箱内断面估算，请实测后再核对。',
    'Door unknown. Using the inner cross-section provisionally. Measure the opening.',
  ],
  gap: ['没有操作余量，需核对实际间隙。', 'No working clearance. Check the actual gap.'],
  equipment: ['叉车参数未填全，仅提供参考顺序。', 'Truck data incomplete. Provisional sequence only.'],
  invalidSettings: [
    '参数无效，请填写正数。只有侧移量允许为零。',
    'Enter positive values. Only side shift can be zero.',
  ],
  truckWidth: [
    '车宽加两侧余量超过门洞或箱内净宽。',
    'Truck width plus both margins exceeds the available width.',
  ],
  truckHeight: ['车身或收拢门架高度超过净空。', 'Truck or lowered mast exceeds available height.'],
  geometry: ['缺少可信的坐标或尺寸。', 'Missing or invalid dimensions or position.'],
  outside: ['货物超出箱内边界。', 'Piece is outside the container.'],
  weight: ['缺少有效的单件含包装毛重。', 'Missing gross piece weight.'],
  capacity: [
    '单件毛重超出当前工况允许载荷。',
    'Piece exceeds capacity at the specified load center and lift.',
  ],
  doorWidth: [
    '按当前朝向无法通过门宽，请核对外包装和余量。',
    'Width with allowance exceeds the opening in this orientation.',
  ],
  doorHeight: [
    '货高含离地或操作余量超过门洞净高。',
    'Load plus travel lift or allowance exceeds the door height.',
  ],
  roof: ['落位前的起升余量不足，存在碰顶风险。', 'Insufficient headroom for placement.'],
  lift: ['所需起升高度超出可用范围。', 'Required lift exceeds available lift height.'],
  forkWall: [
    '叉尖将越过箱头内壁，请重新核对叉长和位置。',
    'Fork tips would cross the end wall. Check tine length and the layout.',
  ],
  forkSupport: [
    '货叉短于货件纵深，需核实叉孔、有效支承与载荷中心。',
    'Tines are shorter than the load. Verify pockets, support and load center.',
  ],
  sideShift: [
    '按直进路线，所需侧移量超过车辆能力。',
    'Required side shift exceeds the current straight-entry limit.',
  ],
  confirmShift: [
    '需侧移对正，待核对侧移行程与门柱余量。',
    'Verify side-shift reach and clearance at the door posts.',
  ],
  stackAtDoor: [
    '不能按最终高度直接过门或箱内起升区不足，需核对门架动作。',
    'Door or lift staging is tight. Verify mast movement before stacking.',
  ],
  stack: [
    '有上层货物，需复核起升净空、叉孔、支撑和抽叉空间。',
    'Stacked load. Check mast, fork pockets, support and fork withdrawal.',
  ],
  noTop: ['下方货物禁止承压。', 'Lower piece has a no-top-load restriction.'],
  collision: ['两件货物的实体相交。', 'Solid cargo volumes intersect.'],
  floating: ['上层货物没有下方支撑。', 'Upper piece has no supporting base.'],
  support: ['底面没有得到完整支撑，需核对承压条件。', 'Partial base support. Verify bearing limits.'],
  forkInterference: [
    '按货叉全插计算，叉尖会碰到前一件货。请核实叉长或增大货间距后重新配载。',
    'Fully inserted forks extend into another piece. Recheck tine length or repack with more clearance.',
  ],
  cycle: [
    '装入、支撑或退车通道相互冲突，当前直进方案无可用顺序。',
    'Access, withdrawal or support dependencies conflict. No sequence for this straight route.',
  ],
  partialOrder: [
    '原单顺序不完整或有重复，以下按坐标重新试算。',
    'Source order incomplete or duplicated. Review the computed sequence.',
  ],
  orderConflict: [
    '原单顺序与可达条件冲突，请先确认调整。',
    'Original order conflicts with access. Confirm the proposed change.',
  ],
  baseBlocked: [
    '配载基础校验未通过，不生成作业顺序。',
    'Base packing checks failed. No loading order issued.',
  ],
  estimated: ['部分箱位为估算值，需完整复核。', 'Some boxes are estimates. Check the complete layout.'],
  balanceExemption: ['本柜按轻载豁免，但超过常规偏载阈值。请复核重心、调载和加固。', 'Light-load exemption exceeds normal balance limits. Review weight distribution and securing.'],
  balance: ['配载有预警，请复核重量分布。', 'Load balance warning. Verify weight distribution.'],
};
export const placementRef = (i) => 'P' + String(i + 1).padStart(3, '0');
export function accessMessage(issue, locale = 'zh-CN') {
  const en = String(locale).toLowerCase().startsWith('en');
  const refs = [issue?.index, issue?.otherIndex]
    .filter((i) => Number.isInteger(i) && i >= 0)
    .map(placementRef);
  const reason =
    reasons[issue?.cause ?? issue?.code]?.[en ? 1 : 0] ?? (en ? 'Check loading conditions.' : '请复核装箱条件。');
  const fmt = (n) => Number(n.toFixed(4));
  const values =
    Number.isFinite(issue?.required) && Number.isFinite(issue?.available)
      ? ' ' +
        (en ? 'Required ' : '需 ') +
        fmt(issue.required) +
        ' ' +
        issue.unit +
        (en ? ', available ' : '，可用 ') +
        fmt(issue.available) +
        ' ' +
        issue.unit
      : '';
  return (refs.length ? refs.join(' / ') + ' · ' : '') + reason + values;
}

const zh = {
  title: '装箱顺序',
  goto: '查看装箱顺序',
  again: '按当前条件重新配载',
  in: '由箱门向箱头送入',
  origin: '箱头 · X = 0',
  doors: '箱门 · X 最大端',
  entry: '← 进箱',
  withdrawal: '退车 →',
  rules: '先装支撑件，再装上层。同一通道先深后浅。按步骤号核对实物，P 编号对应摆放记录。',
  checks:
    '核实车辆固定、门外通道、月台和过桥板承载、地板轮压、门架净空、实际载荷中心、叉孔及抽叉空间。装完按要求加固防移位。',
  pass: '直进几何预检通过',
  review: '顺序试算 · 待复核',
  blocked: '通道受阻 · 不可执行',
  waiting: '配载达标 · 顺序待复核',
  head: '步',
  piece: '货位',
  base: '下方支撑',
  distance: '距门',
  door: '门洞',
  unknown: '未核实',
  adjust: '按当前排布即时校验。修改车辆条件后，可重新配载寻找其他位置。',
  meter: '距门量至货物靠门一面。坐标及距门单位均为 mm。',
  route: '方向按本方案定义，先在实箱确认开门端。未模拟转弯和现场动态操作。',
  diagram: '俯视图内数字为装箱步骤，上下层重叠时按下表核对。',
  blockedRail: '装箱通道未通过，不能打印预检单。',
  diagnostics: '导出诊断 PDF',
};
const en = {
  title: 'Loading order',
  goto: 'See loading order',
  again: 'Repack with these settings',
  in: 'Move in from the doors toward the head',
  origin: 'Head · X = 0',
  doors: 'Door · max X',
  entry: '← Entry',
  withdrawal: 'Exit →',
  rules:
    'Supports first, then upper loads. Go deep to near within the same lane. Follow step numbers. P identifies the placement.',
  checks:
    'Verify immobilization, apron, dock, bridge and floor ratings, wheel loads, mast headroom, load centers, fork entry and withdrawal. Secure cargo after loading.',
  pass: 'Straight path checked',
  review: 'Provisional order · Review',
  blocked: 'Path blocked · Do not load',
  waiting: 'Balanced · Access review',
  head: 'Step',
  piece: 'Ref',
  base: 'Supports',
  distance: 'Door',
  door: 'Opening',
  unknown: 'Unverified',
  adjust: 'Access is checked immediately. Repack to seek a different layout.',
  meter: 'Distance to the door is measured from the nearest cargo face. Coordinates and distances in mm.',
  route: 'Verify the door end on site. Turning and dynamic operations are outside this simulation.',
  diagram: 'Top view numbered by step. Check stacked pieces in the table.',
  blockedRail: 'Path blocked. Printing disabled.',
  diagnostics: 'Export diagnostic PDF',
};
export const loadingCopy = (locale) => (String(locale).startsWith('en') ? en : zh);
