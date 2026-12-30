import { railText, setWorkerLocale } from '../i18n/publicRailMessages.js'
import * as XLSX from 'xlsx'
import { parseSpreadsheet, parseText } from './localImport.js'
import { MAX_ROWS } from './manifest.js'

const COLUMN_LIMIT = 40
const LIMIT = 12000
const fail = message => ({ rows: [], errors: [message] })

// Only the same plain text that will be shown for confirmation may leave this worker.
// Never send the workbook, its file name, formulas, hyperlinks, comments or hidden rows.
async function extractForAI(file) {
  const bytes = await file.arrayBuffer()
  const csv = /\.(csv|tsv)$/i.test(file.name)
  const book = XLSX.read(csv ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : bytes, {
    type: csv ? 'string' : 'array', sheets: 0, sheetRows: MAX_ROWS + 2,
    raw: true, cellStyles: true, cellText: true, cellFormula: true, cellHTML: false,
    sheetStubs: true
  })
  if (book.SheetNames.length !== 1)
    return fail(railText('saveTheRequiredListAs'))
  if (book.Workbook?.Sheets?.[0]?.Hidden) return fail(railText('saveTheSheetAsVisible'))
  const sheet = book.Sheets[book.SheetNames[0]]
  if (!sheet?.['!ref']) return fail(railText('noVisibleListFound'))
  const {s, e} = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref'])
  if (e.r > MAX_ROWS || e.c >= COLUMN_LIMIT)
    return fail(railText('splitTheSpreadsheetIntoAt'))
  let text = '', hidden = false, formula = false
  const warnings = []
  for (let r = s.r; r <= e.r; r++) {
    const row = sheet['!rows']?.[r]
    if (row?.hidden || row?.hpx === 0 || row?.hpt === 0) { hidden = true; continue }
    const cells = []
    for (let c = s.c; c <= e.c; c++) {
      const col = sheet['!cols']?.[c]
      if (col?.hidden || col?.width === 0 || col?.wpx === 0) { hidden = true; continue }
      const addr = XLSX.utils.encode_cell({r, c})
      const cell = sheet[addr]
      if (cell?.f || cell?.F) {
        if (cell.v == null || cell.t === 'z') return fail(addr + railText('hasNoFormulaResultPaste'))
        formula = true
      }
      if (cell?.t === 'e') return fail(addr + railText('containsAnErrorCorrectIt'))
      // Preserve displayed formatting; a format may deliberately display no text.
      let value = ''
      if (cell && cell.t !== 'z') {
        value = String(cell.w ?? XLSX.utils.format_cell(cell)).trim()
        if (/^=/.test(value)) return fail(addr + railText('containsAFormulaPasteVerified'))
        if (!value && cell.v != null && String(cell.v).trim()) hidden = true
      }
      cells.push(value.replace(/[\t\r\n]+/g, ' '))
    }
    const line = cells.join('\t').trimEnd()
    if (line) text += (text ? '\n' : '') + line
    if (text.length > LIMIT) return fail(railText('extractedTextExceeds12000'))
  }
  if (!text) return fail(railText('noVisibleListFound'))
  if (hidden) warnings.push(railText('hiddenContentExcludedCheckThat'))
  if (formula) warnings.push(railText('onlyDisplayedFormulaResultsWere'))
  return { text, warnings, errors: [] }
}

self.onmessage = async ({ data }) => {
  setWorkerLocale(data.locale)
  try {
    const { mode, file, text, extract } = data
    const result = mode === 'text' ? await parseText(text)
      : extract ? await extractForAI(file) : await parseSpreadsheet(file)
    self.postMessage(result)
  } catch {
    self.postMessage(fail(railText('checkTheFormatOrSave')))
  }
}
