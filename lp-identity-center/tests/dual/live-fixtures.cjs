'use strict';
const {randomBytes}=require('node:crypto');
module.exports=source=>[[101,'ADMIN','manager','admin'],[102,'BUSINESS','staff','employee'],[103,'BUSINESS','reserve','employee'],
 ['firm-1','SHIPPER','sender','customer'],['firm-2','CONSIGNEE','recipient','customer']].map(([id,lp,username,role],i)=>({
  id,lp,username,role,source,tag:source+'-'+role,
  name:(source==='lp'?['林涛','周宁','陈宇','云谷设备','远航机械']:['张明','张三','袁林','海川机械','远航设备'])[i],
  pin:randomBytes(12).toString('hex'),code:String(5200+i),email:source+'.'+username+'@example.org'
 }));
