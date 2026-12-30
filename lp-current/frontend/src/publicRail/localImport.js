import { railText } from '../i18n/publicRailMessages.js'
import { sizeUnits, kgUnits, sizeUnit, kgUnit, bareUnit, unitPattern, totalPattern, railPatterns, totalWeight as inputTotalWeight, unitWeight as inputUnitWeight, pieces as inputPieces, perPiece as inputPerPiece } from '../i18n/railImportTerms.js'
import * as XLSX from 'xlsx'
import { guessMapping, parseCargoText, validateCargo } from '../services/excelImport.js'
import { handlingFromRow } from '../services/importHandling.js'
import { constraintBoolean } from '../utils/cargoConstraints.js'
import { MAX_PIECES, MAX_ROWS, parseManifest } from './manifest.js'

const fail = (...errors) => ({ rows: [], errors })
const clean = value => String(value ?? '').trim()
const norm = value => clean(value).normalize('NFKC').toLowerCase()
const dims = ['lengthCm','widthCm','heightCm']
const constraints = ['nonStack','noRotate','keepUpright']

function unitOf(value, pattern, table) {
  const units = new Set((norm(value).match(pattern) || []).map(u => table[u]))
  if (units.size > 1) throw Error(railText('useConsistentUnitsWithinEach'))
  return [...units][0]
}

function collect(entries, read) {
  const rows = [], errors = []
  let count = 0
  for (const [line, value] of entries) {
    try {
      const cargo = read(value)
      // Suppress conversion artefacts (e.g. 1.15 m → 114.99999999999999 cm)
      // without rounding a fractional kilogram obtained from a batch total.
      for (const k of [...dims, 'weightKg']) {
        const n = cargo[k]
        if (Number.isFinite(n)) {
          const display = Number(n.toFixed(9))
          if (Math.abs(display - n) <= Number.EPSILON * Math.abs(n)) cargo[k] = display
        }
      }
      const issues = validateCargo(cargo)
      if (issues.length) throw Error(issues.join('，'))
      count += cargo.quantity
      if (count > MAX_PIECES) return fail(railText('totalQuantityExceeds') + MAX_PIECES + railText('unitsSplitTheList'))
      rows.push(cargo)
    } catch (error) {
      errors.push(railText('row') + line + railText('rowMessage') + error.message)
      if (errors.length >= 8) break
    }
  }
  if (errors.length) return fail(...errors)
  return rows.length ? { rows, errors } : fail(railText('noLoadableCargoDetected'))
}

// Keep the original workbench text parser for names, models, quantities and
// handling labels. Check the source first so it cannot choose one of several
// possible dimensions or assign an unqualified weight to every piece.
function readLine(value) {
  const line = clean(value)
    .replace(railPatterns.quantity, inputPieces)
    .replace(/(\d)\s*pcs?\b/gi, inputPieces).replace(/\/\s*pcs?\b/gi, inputPerPiece)
    .replace(railPatterns.parenthesized, ' $1 ')
    .replace(/，|、/g, ' ').replace(railPatterns.millimeters, 'mm').replace(railPatterns.centimeters, 'cm')
    .replace(railPatterns.dimensionSeparator, '$1×')
    .replace(railPatterns.pieceCount, inputPieces)
    .replace(railPatterns.eachWeight, inputUnitWeight)
    .replace(railPatterns.sumWeight, inputTotalWeight)
    .replace(/(?<=\d)[,](?=\d{3}(?:\D|$))/g, '')
  if (bareUnit.test(line)) throw Error(railText('useOuterDimensionsInCm'))
  const unitText = line.match(railPatterns.unitText) || []
  if (!unitOf(unitText.join(' '), sizeUnit, sizeUnits)) throw Error(railText('specifyDimensionsInCmMm'))
  if ((line.match(railPatterns.dimension) || []).length > 2 ||
      (line.match(railPatterns.count) || []).length > 1)
    throw Error(railText('useOneCargoTypePer'))
  if ((line.match(railPatterns.weight) || []).length !== 1 ||
      railPatterns.ambiguousWeight.test(line))
    throw Error(railText('enterOneDefiniteGrossWeight'))
  const each = unitPattern.test(line) || railPatterns.perPiece.test(line)
  if (each && totalPattern.test(line)) throw Error(railText('checkUnitAndTotalWeights'))
  if (railPatterns.decimalComma.test(line)) throw Error(railText('checkTheWeightFormat'))
  const result = parseCargoText(line)
  const cargo = result.validRows[0]?.cargo
  if (!cargo) throw Error(result.invalidRows[0]?.errors.join('，') || railText('checkTheNameOuterDimensions'))
  if (cargo.quantity > 1 && !each && cargo.totalWeightKg == null)
    throw Error(railText('specifyUnitOrTotalWeight'))
  cargo.name = cargo.name.replace(/[\s:：,，]+$/, '')
  if (!/[a-z0-9\u3400-\u9fff]/i.test(cargo.name)) throw Error(railText('enterACargoName'))
  cargo.remark = ''
  return cargo
}

export async function parseText(input) {
  const text = clean(input)
  if (!text) return fail(railText('pasteTheCargoList'))
  if (text.length > 50000) return fail(railText('splitTheTextAndTry'))
  const first = text.split(/\r?\n/, 1)[0]
  if (first.split(/[\t,]/).length >= 4 && railPatterns.quantityHeader.test(first)) {
    const bytes = new TextEncoder().encode(text)
    return parseSpreadsheet({ name: first.includes('\t') ? railText('manifestTsv') : railText('manifestCsv'), size: bytes.length, arrayBuffer: async () => bytes.buffer })
  }
  const lines = text.split(/\r\n?|\n|[；;]/).map((s,i) => [i+1,s]).filter(([,s]) => s.trim())
  if (lines.length > MAX_ROWS) return fail(railText('label166') + MAX_ROWS + railText('rows'))
  return collect(lines, readLine)
}

// The workbench recognises many supplier headers. Public import only accepts
// unambiguous final handling units. Nested lists go to the review path.
function mappingFor(headers) {
  const m = guessMapping(headers)
  const one = pattern => headers.find(h => pattern.test(h))
  m.name ||= one(railPatterns.description)
  m.quantity ||= one(railPatterns.quantityColumn)
  dims.forEach((k, i) => {
    const axis = 'lwh'[i]
    if (!m[k] || m[k] === m.dimensionText) {
      m[k] = one(new RegExp('^' + axis + '(?:\\W|mm|cm|$)', 'i'))
    }
  })
  if (!m.name || !m.quantity || !(m.dimensionText || dims.every(k => m[k]))) return null
  const weights = headers.filter(h => railPatterns.weightColumn.test(h) && !railPatterns.handling.test(h))
  const each = weights.filter(h => unitPattern.test(h) || /^weightKg$/i.test(h))
  const totals = weights.filter(h => totalPattern.test(h))
  const unknown = weights.filter(h => !each.includes(h) && !totals.includes(h))
  if (!weights.length) return null
  if (each.length > 1 || totals.length > 1 || unknown.length > 1 || (unknown.length && weights.length > 1) ||
      each.some(h => totals.includes(h)) || weights.some(h => bareUnit.test(h)))
    throw Error(railText('specifyGrossUnitWeightOr'))
  m.weightKg = each[0] || unknown[0]
  m.unknown = Boolean(unknown.length)
  m.totalWeightKg = totals[0]
  if (m.__sourceQuantity && m.__packingQuantity) throw Error(railText('listTheFinalPackagedUnits'))
  if ((m.dimensionText && dims.some(k => m[k])) || (!m.dimensionText && new Set(dims.map(k => m[k])).size !== 3) || new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length)
    throw Error(railText('keepJustOneSetOf'))
  if ([...dims.map(k => m[k]), m.dimensionText].some(h => bareUnit.test(h)))
    throw Error(railText('label171'))
  return m
}

const decimal = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/
function measure(text, header, weight = false) {
  const names = weight ? kgUnits : sizeUnits
  const pattern = weight ? kgUnit : sizeUnit
  const heading = norm(header).replace(/(length|width|height|dimension[s]?|weight|^[lwh])(?=mm$|cm$|m$|kg$|g$|t$)/, '$1 ')
  const headerUnit = unitOf(heading, pattern, names)
  const cellUnit = unitOf(text, pattern, names)
  if (cellUnit && headerUnit && cellUnit !== headerUnit) throw Error(railText('cellAndHeaderUnitsDisagree'))
  const unit = cellUnit || headerUnit
  const scalar = norm(text).replace(pattern, '').trim()
  if (!decimal.test(scalar) || !norm(text).startsWith(scalar)) throw Error(railText('verifyThePositiveValueAnd') + header + railText('valueEnd'))
  const n = Number(scalar.replaceAll(',', ''))
  if (unit === 'g') return n / 1000
  if (unit === 'mm') return n / 10
  if (unit === 'm') return n * 100
  if (unit === 't') return n * 1000
  return n
}

function dimensions(raw, m) {
  if (!m.dimensionText) return dims.map(k => measure(raw[m[k]], m[k]))
  const value = norm(raw[m.dimensionText]).replace(/[x×＊*]/g, '×')
  const parts = value.split(/\s*×\s*/)
  if (parts.length !== 3) throw Error(railText('enterLengthWidthHeight'))
  const unit = unitOf(value, sizeUnit, sizeUnits)
  const headerUnit = unitOf(m.dimensionText, sizeUnit, sizeUnits)
  if (!unit && !headerUnit) throw Error(railText('specifyCmMmOrM'))
  if (unit && headerUnit && unit !== headerUnit) throw Error(railText('cellAndHeaderUnitsDisagree'))
  return parts.map(part => measure(part, unit || headerUnit))
}

function readTableRow(raw, m) {
  const amount = clean(raw[m.quantity]).replace(railPatterns.countSuffix, '')
  const quantity = /^\d+(?:\.0+)?$/.test(amount) ? Number(amount) : NaN
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw Error(railText('label177'))
  if (m.unknown && quantity > 1) throw Error(railText('specifyUnitOrTotalWeight'))
  const [lengthCm,widthCm,heightCm] = dimensions(raw,m)
  const total = clean(raw[m.totalWeightKg]) ? measure(raw[m.totalWeightKg], m.totalWeightKg, true) : null
  const weightKg = clean(raw[m.weightKg]) ? measure(raw[m.weightKg], m.weightKg, true) : total == null ? null : total / quantity
  if (total != null && Math.abs(total - quantity * weightKg) > 1e-8) throw Error(railText('unitWeightTimesQuantityDiffers'))
  for (const flag of constraints) {
    const v = raw[m[flag]]
    if (clean(v) && constraintBoolean(v) === null) throw Error(railText('useYesOrNoFor'))
  }
  const name = clean(raw[m.name])
  const type = railPatterns.packageName.test(clean(raw[m.type]) || name) ? 'pallet' : 'normal'
  return {name, model: clean(raw[m.model]), quantity, weightKg, lengthCm,widthCm,heightCm,
    type, remark: clean(raw[m.remark]), ...handlingFromRow(raw,m) }
}

function tableRows(sheet) {
  const range = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref'])
  if (range.e.r > MAX_ROWS || range.e.c > 39) return fail(railText('maximum500RowsAnd40'))
  if (sheet['!merges']?.length) return fail(railText('reviewMergedCells'))
  for (const cell of Object.values(sheet)) {
    if (cell?.f || cell?.F || cell?.t === 'e') return fail(railText('replaceFormulasOrErrorsWith'))
  }
  const lines = XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,blankrows:true,defval:''})
  let m, headers
  const entries = []
  for (const [index,cells] of lines.entries()) {
    if (!cells.some(clean)) continue
    if (!m) {
      headers = cells.map(clean)
      m = mappingFor(headers)
      if (!m && (index >= 9 || cells.filter(clean).length > 2)) break
      continue
    }
    if (cells.some((v,i) => clean(v) && !headers[i])) return fail(railText('someDataColumnsHaveNo'))
    const raw = Object.fromEntries(headers.map((h,i)=>[h,cells[i]]))
    if (railPatterns.total.test(clean(raw[m.name]))) return fail(railText('verifyCountsAndTotalWeight'))
    entries.push([range.s.r+index+1,raw])
  }
  if (!m) return fail(railText('checkHeadersForNameDimensions'))
  return collect(entries, raw => readTableRow(raw,m))
}

export async function parseSpreadsheet(file) {
  const strict = await parseManifest(file)
  // Never re-interpret a recognised template whose data failed validation.
  if (!strict.errors.some(e => e.includes(railText('header')) || e.includes(railText('missingColumnMarker')))) return strict
  try {
    const bytes = await file.arrayBuffer()
    const isText = /\.(csv|tsv)$/i.test(file.name)
    const book = XLSX.read(isText ? new TextDecoder('utf-8',{ fatal:true }).decode(bytes) : bytes, {
      type: isText?'string':'array', raw:true, cellDates:true, cellText:false,cellHTML:false,cellFormula:true,
      sheets:0,sheetRows:MAX_ROWS+2,
    })
    if (book.SheetNames.length !== 1) return strict
    return tableRows(book.Sheets[book.SheetNames[0]])
  } catch (e) {
    return /[\u4e00-\u9fa5]/.test(e.message) ? fail(e.message) : strict
  }
}

