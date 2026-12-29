import assert from 'node:assert/strict';
import {
  createRouteQuote,
  QUOTE_SOURCE_TYPES,
  routeQuoteRateEligibleForOptimization,
  routeRateTotal
} from '../src/services/freightQuote.js';

function quoteFrom(sourceType) {
  return createRouteQuote({
    id: `test-${sourceType}`, currency: 'USD',
    origin: { unLocode: 'CNSHA' }, destination: { unLocode: 'USLAX' },
    validFrom: '2026-12-01', validTo: '2026-12-31',
    source: { type: sourceType, provider: 'local fixture', capturedAt: '2026-12-09T00:00:00Z' },
    rates: [{
      containerId: '40hq', baseFreight: 2000, currency: 'USD', completeness: 'COMPLETE',
      availability: { status: 'LIMITED', maxUnits: 2 },
      charges: [
        { category: 'TERMINAL', amount: 100, basis: 'PER_CONTAINER', applicability: 'APPLIES' },
        { category: 'OTHER', amount: 50, basis: 'PER_BILL', applicability: 'APPLIES' }
      ]
    }]
  });
}

const context = { quantity: 2, shipmentDate: '2026-12-12' };
// Even a fully populated index reference is market context, not a bookable quote.
const indexReference = quoteFrom(QUOTE_SOURCE_TYPES.INDEX_REFERENCE);
assert.deepEqual(indexReference.validationErrors, []);
assert.deepEqual(routeQuoteRateEligibleForOptimization(indexReference, indexReference.rates[0], context), {
  eligible: false, reason: 'index-reference-not-actionable'
});

for (const sourceType of [QUOTE_SOURCE_TYPES.MANUAL, QUOTE_SOURCE_TYPES.EXCEL,
  QUOTE_SOURCE_TYPES.OFFICIAL_API, QUOTE_SOURCE_TYPES.BROWSER_ASSISTED]) {
  const quote = quoteFrom(sourceType);
  assert.deepEqual(routeRateTotal(quote.rates[0], context), {
    total: 4250, complete: true, missing: [], currency: 'USD'
  });
  assert.deepEqual(routeQuoteRateEligibleForOptimization(quote, quote.rates[0], context), {
    eligible: true, reason: '', total: 4250
  }, `valid ${sourceType} quote must stay eligible`);
}

const quote = quoteFrom(QUOTE_SOURCE_TYPES.MANUAL);
const rate = quote.rates[0];
assert.equal(routeQuoteRateEligibleForOptimization(quote, rate, { ...context, quantity: 3 }).reason, 'equipment-limit-exceeded');
assert.equal(routeQuoteRateEligibleForOptimization(quote, rate, { ...context, shipmentDate: '2027-01-01' }).reason, 'quote-expired');
assert.equal(routeQuoteRateEligibleForOptimization(quote, { ...rate, currency: 'CNY' }, context).reason, 'currency-mismatch');
assert.equal(routeQuoteRateEligibleForOptimization(quote, { ...rate, completeness: 'BASE_ONLY' }, context).reason, 'incomplete-charges');
assert.equal(routeQuoteRateEligibleForOptimization(quote, { ...rate, availability: { status: 'UNKNOWN' } }, context).reason, 'equipment-availability-unknown');
console.log('Freight quote eligibility passed: index reference rejected, four actionable sources retained, pricing and validity guards preserved.');
