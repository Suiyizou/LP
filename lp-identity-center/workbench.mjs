// A native workstation never becomes an OIDC session just by sending a name,
// a role or a cookie. Both origins must see this browser before the provider
// can accept a live directory session as the authentication event.
export function installWorkbench({app,lp,issuer,cookie,random,fail,begin,txs,name,resolveNative,
                                  launch,resolveLink,bookingReady,loginName}) {
 const tagOptions={secure:true,httpOnly:true,sameSite:'lax',path:'/oidc'};
 const opOptions={...tagOptions,path:'/identity'};
 const link='__Secure-dws_booking',pending=new Map();
 const denied=(res,status)=>res.status([400,401,403,409,429].includes(status)?status:503).json({ok:false});
 const trusted=req=>req.get('Origin')===lp && req.get('Sec-Fetch-Site')==='same-origin' &&
   Object.keys(req.query).length===0;
 const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(id);
 const proofName=view=>'__Secure-dws_view_'+view;
 const tagName=state=>'__Secure-dws_op_'+state;
 const op=new URL(issuer);
 const viewOf=u=>({source:u.source,subject:u.subject,role:u.role,revision:u.revision,email:u.email,
   displayName:u.displayName,username:loginName(u),ownerKey:u.ownerKey,namespace:u.namespace});
 const matches=(a,u)=>!!u&&a.session.token===u.session.token&&
   JSON.stringify(viewOf(a))===JSON.stringify(viewOf(u));
 app.post('/oidc/workbench/check',async(req,res)=>{
  if(!trusted(req)||req.get('X-Booking-Entry')!=='workbench'||!req.is('application/json'))return denied(res,403);
  if(!bookingReady())return denied(res,503);
  const token=req.get('X-Auth-Token');
  if(!valid(token))return denied(res,401);
  if(pending.size>=500)return denied(res,429);
  try{
   const user=await resolveNative(token,req);
   if(!user.bookingEnabled||!user.email)return denied(res,403);
   const view=random(),tag=random();
   pending.set(view,{tag,user,old:cookie(req,name),until:Date.now()+60000});
   res.cookie(proofName(view),tag,{...tagOptions,maxAge:60000});
   return res.json({view});
  }catch(e){return denied(res,e.status)}
 });
 // A POST with a fresh browser-bound, single-use view. The underlying
 // directory credential is never put into an HTML form or a navigation URL.
 async function start(req,res){
  const view=req.body?.view;
  if(!trusted(req)||!valid(view)||Object.keys(req.body).length!==1)throw fail(403);
  const entry=pending.get(view);
  if(!entry||entry.until<=Date.now()||entry.tag!==cookie(req,proofName(view))||
     entry.old!==cookie(req,name)||!pending.delete(view))throw fail(409);
  res.clearCookie(proofName(view),tagOptions);
  const id=cookie(req,link);
  if(valid(id)){
   const prev=await resolveLink(id);
   if(prev&&matches(entry.user,prev.user))return launch(req,res,prev.uid,prev.user);
  }
  return begin(req,res,'/oidc/booking',viewOf(entry.user),{user:entry.user});
 }
 function transaction(params){
  if(params.client_id!=='drewes-portal'||!valid(params.state))return;
  const tx=txs.get(params.state);
  if(!tx?.native)return;
  if(tx.until<=Date.now())throw fail(409);
  return tx;
 }
 // Without this round trip, forwarding an authorization URL to a different
 // browser could sign that browser in as the sender before the RP callback.
 function bind(req,res){
  const tx=transaction(req.query);
  if(!tx)return;
  const state=req.query.state,n=tx.native;
  if(req.originalUrl!==n.request)throw fail(409);
  if(!n.tag){
   n.tag=random();
   res.cookie(tagName(state),n.tag,{...opOptions,maxAge:120000});
   res.redirect(303,lp+'/oidc/workbench/proof?state='+state);
   return {redirect:true};
  }
  if(!n.proved||n.bound||cookie(req,tagName(state))!==n.tag)throw fail(409);
  n.bound=true;
  return {user:n.user};
 }
 app.get('/oidc/workbench/proof',(req,res)=>{
  const state=req.query.state,tx=valid(state)&&txs.get(state);
  if(!tx?.native?.tag||tx.until<=Date.now()||tx.native.proved||tx.native.bound||
     tx.tag!==cookie(req,'__Secure-lp_tx_'+state)||tx.old!==cookie(req,name))throw fail(409);
  tx.native.proved=true;
  return res.redirect(303,op.origin+tx.native.request);
 });
 function login(params,req){
  const tx=transaction(params);
  if(!tx)return;
  const n=tx.native;
  if(!n.bound||n.used||cookie(req,tagName(params.state))!==n.tag)throw fail(409);
  n.used=true;
  return n.user;
 }
 function complete(res,state,tx,user,uid,save){
  if(!tx.native.bound||!matches(tx.native.user,user)||user.ended||
     JSON.stringify(tx.recover)!==JSON.stringify(viewOf(user)))throw fail(409);
  const id=random();
  save(id,{key:user.key,uid,subject:user.subject},user.until);
  res.cookie(link,id,{...tagOptions,maxAge:user.until-Date.now()});
 }
 const timer=setInterval(()=>{for(const [id,item] of pending)if(item.until<=Date.now())pending.delete(id)},15000);
 timer.unref();
 return {start,bind,login,complete,close:()=>clearInterval(timer)};
}
