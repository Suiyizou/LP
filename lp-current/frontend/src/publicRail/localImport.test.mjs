import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'
import { parseText, parseSpreadsheet } from './localImport.js'
import { prepareRailPlan, railEquipment, railRow } from '../services/railPlan.js'

function workbook(data, modify) {
  const wb = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet(data)
  XLSX.utils.book_append_sheet(wb, sheet, '货物')
  modify?.(wb, sheet)
  return new File([XLSX.write(wb,{type:'buffer',bookType:'xlsx'})],'清单.xlsx')
}
const successful = async promise => {
  const {rows,errors}=await promise
  assert.deepEqual(errors, [])
  assert.ok(rows.length)
  return rows
}
const rejected = async (promise, reason) => {
  const {rows,errors}=await promise
  assert.deepEqual(rows, [])
  assert.match(errors.join(' '),reason)
}

test('工作台文本识别保留禁压与定向，合计毛重按件数换算', async () => {
  const rows = await successful(parseText('电机托盘 120×100×115 cm，4 件，单重 900 kg，禁压，固定朝向\n备件托盘 1200×1000×1150 mm，4 件，总重 3600 kg，禁压'))
  assert.deepEqual(rows.map(r=>[r.name,r.noRotate,r.nonStack,r.weightKg]), [['电机托盘',true,true,900],['备件托盘',false,true,900]])
  const plan = prepareRailPlan(railEquipment('20gp'),rows.map(railRow))
  assert.deepEqual(plan.problems,[])
  assert.equal(plan.totalKg,7200)
  assert.equal(plan.quantity,8)
  assert.equal(plan.volumeM3,11.04)
})

test('毫米、厘米、米与公斤、克、吨按原始单位换算', async () => {
  const rows = await successful(parseText('机柜 长120厘米 宽100厘米 高115厘米 数量4 单重900千克；托盘 1.2x1x1.15m 4件 总重3.6吨；木箱 1200mmx1000mmx1150mm 4件 单重900000g'))
  assert.deepEqual(rows.map(r=>[r.lengthCm,r.widthCm,r.heightCm,r.quantity,r.weightKg]),Array.from({length:3},()=>[120,100,115,4,900]))
})

test('文本拒绝不完整、多种口径、含冲突数据的输入，不部分导入', async () => {
  for (const line of ['机柜 120x100x115 4件 单重900kg','机柜 120mmx100cmx115cm 4件 单重900kg','机柜 120x100x115cm 4件','机柜 120x100x115cm 4件 毛重900kg','机柜 120x100x115cm 4件 单重900kg 总重1200kg','机柜 120x100x115cm 4件 净重900kg','机柜 120x100x115cm 3件 4箱 单重900kg']) {
    await rejected(parseText('木箱 120x100x115cm 1件 单重300kg\n'+line),/第 2 行/)
  }
  await rejected(parseText('机柜 120x100x115cm 2001件 单重900kg'),/2000/)
  await rejected(parseText('电机\n'.repeat(501)),/500/)
})

test('工作台供应商表头识别，带标题行和单位的非模板清单',async()=>{
  const rows=await successful(parseSpreadsheet(workbook([['出口包装清单'],['货物名称','长(mm)','宽(mm)','高(mm)','数量','总毛重(kg)','备注'],['设备托盘',1200,1000,1150,4,3600,'不可承重，禁止旋转']])))
  assert.deepEqual(rows.map(r=>[r.name,r.lengthCm,r.widthCm,r.heightCm,r.quantity,r.weightKg,r.nonStack,r.noRotate]),[['设备托盘',120,100,115,4,900,true,true]])
})

test('中英文列名、合并尺寸、按表头吨与毫米换算', async()=>{
  for (const data of [
    [['ITEM DESCRIPTION','Dimension(mm)','QTY','Unit Gross Weight(kg)'],['设备','1200×1000×1150',4,900]],
    [['品名','尺寸','数量','总重(吨)'],['设备','120×100×115cm',4,3.6]],
    [['品名','长宽高(cm)','件数','单重kg','总重kg'],['设备','120×100×115',4,900,3600]],
    [['品名','L(mm)','W(mm)','H(mm)','件数','单重(kg)'],['设备',1200,1000,1150,4,900]],
  ]) {
    const [row]=await successful(parseSpreadsheet(workbook(data)))
    assert.deepEqual([row.name,row.quantity,row.weightKg,row.lengthCm,row.widthCm,row.heightCm],['设备',4,900,120,100,115])
  }
})

test('可直接粘贴表格或传统模板，识别限制标签',async()=>{
  const text='品名\t尺寸(mm)\t件数\t总重(吨)\t可旋转\t可承重\n木箱\t1200×1000×1150\t4\t3.6\t否\t否'
  const [r]=await successful(parseText(text))
  assert.equal(r.noRotate,true)
  assert.equal(r.nonStack,true)
  assert.equal(r.weightKg,900)
  const [m]=await successful(parseText('货物名称,长,宽,高,数量,单重kg,备注\n木箱,120,100,115,4,900,禁压'))
  assert.equal(m.nonStack,true)
})

test('不推断模糊重、净重、公式、缺失重或冲突的货物',async()=>{
  const testTable = (weight,value) => parseSpreadsheet(workbook([['品名','尺寸(mm)','件数',weight],['电机','1200x1000x1150',4,value]]))
  await rejected(testTable('毛重(kg)',900),/单重/)
  await rejected(testTable('单件净重',900),/毛重/)
  await rejected(testTable('单重(kg)','900g'),/单位/)
  await rejected(testTable('单重(kg)',null),/重量/)
  await rejected(parseText('名称,长,宽,高,数量,单重kg,总重kg\n设备,120,100,115,4,900,300'),/不一致/)
  await rejected(parseText('品名,尺寸(cm),数量,总重kg\n设备,1200x1000x1150mm,4,3600'),/单位/)
  await rejected(parseText('品名,尺寸(mm),数量,总重kg\n设备,1200x1000x1150,4,3600\n合计,1200x1000x1150,4,3600'),/合计/)
  const lines=[['品名','尺寸(mm)','件数','总重(kg)'],['木箱','1200x1000x1150',4,3600]]
  await rejected(parseSpreadsheet(workbook(lines,(_,sheet)=>{sheet.D2.f='4*900'})),/公式/)
  await rejected(parseSpreadsheet(workbook(lines,wb=>XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(lines),'二'))),/一个工作表/)
})

