import test from 'node:test';
import assert from 'node:assert/strict';
import {federate,ownerFor,bookingName} from '../../booking-sources.mjs';

function fixture(id){
 const internal=typeof id==='number',kind=internal?'internal':'customer';
 return {kind,subject:kind+':'+id,namespace:'logisticspluscn',role:internal?'employee':'customer',
   displayName:'周宁',session:{[internal?'user':'customer']:{id}}};
}
test('Preserve existing LP identity and allocate separate numeric employee IDs',()=>{
 for(const id of [1,102,Number.MAX_SAFE_INTEGER]){
  const a=federate(fixture(id),'lp'),b=federate(fixture(id),'drewes');
  assert.equal(a.subject,'internal:'+id);
  assert.equal(b.subject,'internal:'+String(8000000000000000000n+BigInt(id)));
  assert(BigInt(b.subject.slice(9)) < (1n<<63n));
  assert.equal(ownerFor(a),'logisticspluscn_staff-'+id);
  assert.notEqual(ownerFor(a),ownerFor(b));
  assert.equal(b.session.user.id,id);
  assert.equal(bookingName(b),'Drewes · 周宁（员工）');
  assert.equal(a.displayName,b.displayName);
  assert.equal(ownerFor({...a,role:'admin'}),null);
 }
});
test('Customer aliases remain stable across login, email, and label changes',()=>{
 const a=federate(fixture('firm-1'),'lp'),b=federate(fixture('firm-1'),'drewes');
 assert.equal(a.subject,'customer:firm-1');
 assert.notEqual(b.subject,a.subject);
 assert.equal(ownerFor(b),'logisticspluscn_'+b.customerId);
 assert.equal(federate({...fixture('firm-1'),email:'other@example.org',displayName:'新名称'},'drewes').subject,b.subject);
 assert.match(b.subject,/^customer:dws-[a-f0-9]{64}$/);
 assert.throws(()=>federate(fixture(b.customerId),'lp'));
 assert.throws(()=>federate(fixture('staff-102'),'lp'));
 assert.equal(federate(fixture('dws-legacy'),'lp').customerId,'dws-legacy');
 assert.throws(()=>federate(fixture('firm-1'),'unknown'));
 assert.throws(()=>bookingName({...b,role:'super_admin'}));
});
