// LP-only diagnostic. No Booking credentials, account mapping or Booking grant.
import * as oidc from 'openid-client';
import {randomBytes} from 'node:crypto';
import {problem} from './ui.mjs';
import {bookingReceipt} from './booking-receipt.mjs';

const clientId='lp-booking-preview', route='/oidc/booking';
const opts={httpOnly:true,secure:true,sameSite:'lax',path:route};
const receiptName='__Secure-lp_booking_receipt';
const txName=state=>'__Secure-lp_preview_'+state;
const random=()=>randomBytes(32).toString('base64url');

export function createBookingPreview(lp){
 const key=random(), callback=lp+route+'/callback';
 const registration={client_id:clientId,client_secret:key,redirect_uris:[callback],response_types:['code'],
  grant_types:['authorization_code'],token_endpoint_auth_method:'client_secret_basic',id_token_signed_response_alg:'RS256'};
 const pending=new Map(),receipts=new Map();
 setInterval(()=>{
  for(const records of [pending,receipts])for(const [k,t] of records)if(t.until<=Date.now())records.delete(k);
 },15000).unref();

 // Only accept a request from this LP instance, for the same centre session.
 function allowed(params,user){
  const t=pending.get(params.state);
  return !!(t && t.until>Date.now() && user?.key===t.key && user.bookingEnabled &&
   user.subject===t.subject && params.redirect_uri===callback && params.scope==='openid' &&
   params.prompt==='none' && params.code_challenge_method==='S256' &&
   params.code_challenge===t.challenge && params.nonce===t.nonce);
 }
 function install(app,{issuer,provider,transport,resolve,cookie,booking,fail}){
  const config=new oidc.Configuration({issuer,authorization_endpoint:issuer+'/auth',token_endpoint:issuer+'/token',
   userinfo_endpoint:issuer+'/me',jwks_uri:issuer+'/jwks',id_token_signing_alg_values_supported:['RS256']},
   clientId,key,oidc.ClientSecretBasic(key));
  config[oidc.customFetch]=transport;
  oidc.enableNonRepudiationChecks(config);
  const matches=(t,{s,user})=>t.version===s.version&&t.key===user.key&&t.subject===user.subject&&
   t.role===user.role&&!user.ended&&user.bookingEnabled;
  function invalid(res,status=409){
   return res.status(status).type('html').send(problem('请从 LP 工作台重新打开订舱','本次核验已结束，或当前登录身份已变化。'));
  }
  async function begin(req,res,{s,user}){
   if(req.method!=='GET'||req.get('Sec-Fetch-Site')==='cross-site'||Object.keys(req.query).length)return invalid(res,400);
   if(pending.size+receipts.size>=1000)throw fail(429);
   const state=oidc.randomState(),nonce=oidc.randomNonce(),verifier=oidc.randomPKCECodeVerifier(),tag=random();
   const challenge=await oidc.calculatePKCECodeChallenge(verifier);
   const url=oidc.buildAuthorizationUrl(config,{scope:'openid',prompt:'none',response_type:'code',redirect_uri:callback,
    state,nonce,code_challenge_method:'S256',code_challenge:challenge});
   pending.set(state,{nonce,tag,verifier,challenge,version:s.version,key:user.key,subject:user.subject,
    role:user.role,until:Date.now()+90000});
   res.cookie(txName(state),tag,{...opts,maxAge:90000});
   res.redirect(303,url.href);
  }
  app.get(route+'/callback',async(req,res)=>{
   const url=new URL(req.originalUrl,lp), state=url.searchParams.get('state'), t=pending.get(state);
   if(req.method!=='GET'||!t||t.until<=Date.now()||url.searchParams.getAll('state').length!==1||
     t.tag!==cookie(req,txName(state)))return invalid(res);
   pending.delete(state);
   res.clearCookie(txName(state),opts);
   const codes=url.searchParams.getAll('code');
   if(codes.length!==1||!/^[-_a-zA-Z0-9.]{24,512}$/.test(codes[0])||url.searchParams.has('error'))return invalid(res);
   if(!matches(t,await resolve(req)))return invalid(res);
   // Never send a live code or a token to the receipt page. Never reissue an LP session here.
   const tokens=await oidc.authorizationCodeGrant(config,url,{pkceCodeVerifier:t.verifier,
    expectedState:state,expectedNonce:t.nonce,idTokenExpected:true});
   const token=await provider.AccessToken.find(tokens.access_token);
   if(token?.clientId!==clientId)throw fail(403);
   try{
    if(tokens.claims()?.sub!==t.subject||token.accountId!==t.subject)throw fail(403);
    const info=await oidc.fetchUserInfo(config,tokens.access_token,t.subject);
    if(info.role!==t.role||info.sub!==t.subject)throw fail(403);
   }finally{
    await token.destroy();
   }
   const id=random();
   receipts.set(id,{key:t.key,version:t.version,subject:t.subject,role:t.role,
    mask:codes[0].slice(0,4)+'••••••••'+codes[0].slice(-4),until:Date.now()+30000});
   res.cookie(receiptName,id,{...opts,maxAge:30000});
   res.redirect(303,route+'/receipt');
  });
  app.get(route+'/receipt',async(req,res)=>{
   const id=cookie(req,receiptName),t=receipts.get(id);
   if(req.method!=='GET'||!t||t.until<=Date.now()||Object.keys(req.query).length)return invalid(res);
   receipts.delete(id);
   res.clearCookie(receiptName,opts);
   if(!matches(t,await resolve(req)))return invalid(res);
   res.set({'Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'Referrer-Policy':'no-referrer','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'});
   res.type('html').send(bookingReceipt(t.mask,t.role,booking));
  });
  return begin;
 }
 return {registration,allowed,install};
}
