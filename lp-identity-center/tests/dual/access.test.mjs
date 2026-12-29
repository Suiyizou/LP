import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sharedAdminAccess,drewesAccess} from '../../booking-access.mjs';
const grant={enabled:true,subject:'internal:1',username:'operator',revision:3};
const user={source:'drewes',kind:'internal',directorySubject:'internal:1',role:'admin',session:{user:{id:1,status:'ACTIVE',role:'ADMIN',username:'operator'}}};
test('a single current registered administrator is eligible',()=>{
 assert(drewesAccess(user,grant).permissions.includes('booking'));
 for(const change of [{source:'lp'},{kind:'customer'},{directorySubject:'internal:3'},{role:'employee'}])
  assert.throws(()=>drewesAccess({...user,...change},grant),{status:403});
 for(const change of [{id:3},{username:'other'},{role:'BUSINESS'},{status:'DISABLED'}])
  assert.throws(()=>drewesAccess({...user,session:{user:{...user.session.user,...change}}},grant),{status:403});
 for(const change of [{enabled:false},{revision:0},{username:'old'},{subject:'internal:3'}])
  assert.throws(()=>drewesAccess(user,{...grant,...change}),{status:403});
});
test('restricted administrators retain personal pages, not orders, exports or shared settings',()=>{
 for(const p of ['/','/tasks','/compare/2','/help/','/logout'])assert(sharedAdminAccess(p));
 for(const p of ['/settings','/settings/users','/settings/quote-audit','/settings/audit/export.csv','/settings/templates',
 '/bookings','/bookings/123','/api/bookings/rows','/api/bookings/9/card','/internal','/other'])assert(!sharedAdminAccess(p));
});
