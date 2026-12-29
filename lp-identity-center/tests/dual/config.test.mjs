import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bookingConfig} from '../../booking-config.mjs';

const production={lp:'https://www.logisticspluscn.com',booking:'https://booking.logisticspluscn.com',test:false,nativeLab:true};
const lab={lp:'https://localhost:19443',booking:'https://127.0.0.1:19444',test:true,nativeLab:true};
const old={LP_BOOKING_PREVIEW:'1',LP_BOOKING_DEMO_SSO:'1',LP_BOOKING_DIRECT_ENTRY:'1',LP_LOCAL_DUAL:'1',
  LP_BOOKING_SHARE_USERNAME:'1',LP_TEST_ARCHIVED_DREWES:'1'};
const configured={...old,LP_BOOKING_MODE:'guarded',LP_BOOKING_UPSTREAM_PORT:'18444',
  LP_DREWES_ORIGIN:'https://portal.example.org',LP_DREWES_DIRECTORY_PORT:'18582'};

test('Historical local flags never grant production access or mount a receipt',()=>{
  const c=bookingConfig(old,production);
  assert.equal(c.preview,false);
  assert.equal(c.direct,false);
  assert.equal(c.drewes,null);
  assert.equal(c.archivedDirectory,false);
  assert.equal(bookingConfig({LP_BOOKING_PREVIEW:'1'},lab).preview,true);
});
test('Production policy uses explicit RP, directory and sharing settings',()=>{
  const c=bookingConfig(configured,production);
  assert.equal(c.preview,false);
  assert.equal(c.guarded,true);
  assert.equal(c.archivedDirectory,false);
  assert.equal(c.drewes,configured.LP_DREWES_ORIGIN);
  assert.equal(c.drewesPort,18582);
  assert.equal(c.upstreamPort,18444);
  assert.equal(bookingConfig({...old,LP_BOOKING_MODE:'oidc'},production).drewes,null);
});
test('Reject invalid configuration instead of opening the wrong service',()=>{
  for(const patch of [
    {LP_BOOKING_MODE:'other'}, {LP_BOOKING_SHARE_USERNAME:'0'},
    ...['http://drewes.example.org','https://user@portal.example.org','https://example.org/redirect',
      'https://drewes.localhost:19445',production.lp,production.booking,production.lp+':8443'].map(LP_DREWES_ORIGIN=>({LP_DREWES_ORIGIN})),
    ...['18082','18915','18582','443','65536','abc',''].map(LP_BOOKING_UPSTREAM_PORT=>({LP_BOOKING_UPSTREAM_PORT})),
    {LP_DREWES_DIRECTORY_PORT:undefined}
  ])assert.throws(()=>bookingConfig({...configured,...patch},production));
  assert.throws(()=>bookingConfig(configured,lab));
});
