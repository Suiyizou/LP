const PLACES={
  shanghai:[31.23,121.47,'上海'],ningbo:[29.87,121.55,'宁波'],zhoushan:[29.99,122.21,'舟山'],suzhou:[31.30,120.62,'苏州'],nanjing:[32.06,118.80,'南京'],
  shenzhen:[22.54,114.06,'深圳'],shekou:[22.48,113.92,'蛇口'],yantian:[22.58,114.27,'盐田'],guangzhou:[23.13,113.26,'广州'],nansha:[22.80,113.53,'南沙'],
  qingdao:[36.07,120.38,'青岛'],tianjin:[38.99,117.79,'天津'],xingang:[39.00,117.80,'天津新港'],xiamen:[24.48,118.09,'厦门'],dalian:[38.91,121.61,'大连'],
  lianyungang:[34.75,119.37,'连云港'],'hong kong':[22.29,114.17,'香港'],hongkong:[22.29,114.17,'香港'],kaohsiung:[22.61,120.28,'高雄'],keelung:[25.13,121.74,'基隆'],
  busan:[35.10,129.04,'釜山'],incheon:[37.45,126.60,'仁川'],tokyo:[35.65,139.77,'东京'],yokohama:[35.44,139.64,'横滨'],kobe:[34.68,135.19,'神户'],
  osaka:[34.65,135.43,'大阪'],nagoya:[35.08,136.88,'名古屋'],singapore:[1.29,103.85,'新加坡'],'port klang':[3.00,101.39,'巴生港'],klang:[3.00,101.39,'巴生港'],
  'tanjung pelepas':[1.36,103.55,'丹戎帕拉帕斯'],'laem chabang':[13.08,100.88,'林查班'],bangkok:[13.70,100.58,'曼谷'],'ho chi minh':[10.75,106.75,'胡志明'],haiphong:[20.86,106.68,'海防'],
  jakarta:[-6.10,106.88,'雅加达'],manila:[14.60,120.95,'马尼拉'],colombo:[6.93,79.84,'科伦坡'],mumbai:[19.08,72.88,'孟买'],'nhava sheva':[18.95,72.95,'那瓦舍瓦'],
  chennai:[13.08,80.29,'钦奈'],karachi:[24.86,66.99,'卡拉奇'],'jebel ali':[25.01,55.06,'杰贝阿里'],dubai:[25.01,55.06,'迪拜'],'abu dhabi':[24.45,54.38,'阿布扎比'],
  doha:[25.28,51.53,'多哈'],dammam:[26.43,50.10,'达曼'],sohar:[24.35,56.74,'苏哈尔'],djibouti:[11.59,43.15,'吉布提'],mombasa:[-4.05,39.67,'蒙巴萨'],
  'dar es salaam':[-6.82,39.28,'达累斯萨拉姆'],durban:[-29.87,31.03,'德班'],'cape town':[-33.92,18.42,'开普敦'],lagos:[6.45,3.39,'拉各斯'],alexandria:[31.20,29.92,'亚历山大'],
  'port said':[31.26,32.30,'塞得港'],istanbul:[41.01,28.98,'伊斯坦布尔'],piraeus:[37.94,23.64,'比雷埃夫斯'],genoa:[44.41,8.93,'热那亚'],'la spezia':[44.10,9.83,'拉斯佩齐亚'],
  barcelona:[41.39,2.18,'巴塞罗那'],valencia:[39.47,-0.38,'瓦伦西亚'],algeciras:[36.14,-5.45,'阿尔赫西拉斯'],rotterdam:[51.95,4.14,'鹿特丹'],antwerp:[51.22,4.40,'安特卫普'],
  hamburg:[53.55,9.99,'汉堡'],bremerhaven:[53.54,8.58,'不来梅哈芬'],'le havre':[49.49,0.11,'勒阿弗尔'],felixstowe:[51.96,1.35,'费利克斯托'],'london gateway':[51.51,0.50,'伦敦门户'],
  southampton:[50.90,-1.40,'南安普顿'],gothenburg:[57.71,11.97,'哥德堡'],gdansk:[54.40,18.67,'格但斯克'],'st petersburg':[59.93,30.30,'圣彼得堡'],'saint petersburg':[59.93,30.30,'圣彼得堡'],
  'new york':[40.67,-74.01,'纽约'],newyork:[40.67,-74.01,'纽约'],newark:[40.74,-74.17,'纽瓦克'],savannah:[32.08,-81.09,'萨凡纳'],charleston:[32.78,-79.93,'查尔斯顿'],
  norfolk:[36.85,-76.30,'诺福克'],miami:[25.77,-80.19,'迈阿密'],houston:[29.76,-95.37,'休斯敦'],'new orleans':[29.95,-90.07,'新奥尔良'],'los angeles':[33.74,-118.27,'洛杉矶'],
  losangeles:[33.74,-118.27,'洛杉矶'],'long beach':[33.75,-118.19,'长滩'],longbeach:[33.75,-118.19,'长滩'],oakland:[37.80,-122.28,'奥克兰'],seattle:[47.61,-122.33,'西雅图'],
  tacoma:[47.25,-122.44,'塔科马'],vancouver:[49.29,-123.12,'温哥华'],'prince rupert':[54.31,-130.32,'鲁珀特王子港'],chicago:[41.88,-87.63,'芝加哥'],dallas:[32.78,-96.80,'达拉斯'],
  'kansas city':[39.10,-94.58,'堪萨斯城'],memphis:[35.15,-90.05,'孟菲斯'],atlanta:[33.75,-84.39,'亚特兰大'],toronto:[43.65,-79.38,'多伦多'],montreal:[45.50,-73.57,'蒙特利尔'],
  sydney:[-33.87,151.21,'悉尼'],melbourne:[-37.84,144.92,'墨尔本'],brisbane:[-27.38,153.17,'布里斯班'],fremantle:[-32.06,115.75,'弗里曼特尔'],auckland:[-36.84,174.77,'奥克兰(新西兰)'],
  tauranga:[-37.64,176.18,'陶朗加'],'panama city':[8.98,-79.52,'巴拿马城'],balboa:[8.95,-79.56,'巴尔博亚'],colon:[9.36,-79.90,'科隆'],manzanillo:[19.05,-104.32,'曼萨尼约'],
  'lazaro cardenas':[17.92,-102.17,'拉萨罗卡德纳斯'],milan:[45.46,9.19,'米兰'],santos:[-23.96,-46.33,'桑托斯'],'buenos aires':[-34.60,-58.38,'布宜诺斯艾利斯'],cartagena:[10.39,-75.51,'卡塔赫纳'],
  callao:[-12.05,-77.15,'卡亚俄'],valparaiso:[-33.04,-71.62,'瓦尔帕莱索'],lima:[-12.05,-77.04,'利马']
};

Object.assign(PLACES,{
 'tianjin xingang':PLACES.tianjin,pusan:PLACES.busan,
 toronto:[43.65,-79.38,'多伦多'],atlanta:[33.75,-84.39,'亚特兰大'],
 tacoma:[47.27,-122.41,'塔科马'],altamira:[22.40,-97.92,'阿尔塔米拉'],
 charleston:[32.78,-79.93,'查尔斯顿']
});
(function(){for(const k in PLACES){const zh=PLACES[k][2];if(zh&&!(zh in PLACES))PLACES[zh]=PLACES[k];}})();
function normKey(s){return String(s||'').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g,' ').replace(/^\s+|\s+$/g,'');}
/* ---------- UN/LOCODE（常见港口） ---------- */
const PORTS_CODE={
  shanghai:'CNSHA',ningbo:'CNNGB',suzhou:'CNSZH',zhoushan:'CNZOS',qingdao:'CNTAO',tianjin:'CNTSN',xingang:'CNTSN',xiamen:'CNXMN',shekou:'CNSHK','hong kong':'HKHKG',hongkong:'HKHKG',shenzhen:'CNYTN',yantian:'CNYTN',
  busan:'KRPUS',yokohama:'JPYOK',tokyo:'JPTYO',kobe:'JPUKB',osaka:'JPOSA',nagoya:'JPNGO',singapore:'SGSIN','port klang':'MYPKG',klang:'MYPKG','tanjung pelepas':'MYTPP','laem chabang':'THLCH',bangkok:'THBKK','ho chi minh':'VNSGN',haiphong:'VNHPH',
  jakarta:'IDJKT',manila:'PHMNL',colombo:'LKCMB',mumbai:'INBOM','nhava sheva':'INNSA',chennai:'INMAA',karachi:'PKKHI','jebel ali':'AEJEA',dubai:'AEJEA','abu dhabi':'AEAUH',doha:'QADOH',dammam:'SADMM',sohar:'OMSOH',
  djibouti:'DJJIB',mombasa:'KEMBA','dar es salaam':'TZDAR',durban:'ZADUR','cape town':'ZACPT',lagos:'NGLOS',alexandria:'EGALY','port said':'EGPSD',
  istanbul:'TRIST',piraeus:'GRPIR',genoa:'ITGOA','la spezia':'ITSPE',barcelona:'ESBCN',valencia:'ESVLC',algeciras:'ESALG',rotterdam:'NLRTM',antwerp:'BEANR',hamburg:'DEHAM',bremerhaven:'DEBRV','le havre':'FRLEH',felixstowe:'GBFXT','london gateway':'GBLGP',southampton:'GBSOU',gothenburg:'SEGOT',gdansk:'PLGDN','st petersburg':'RULED','saint petersburg':'RULED',
  'new york':'USNYC',newyork:'USNYC',newark:'USEWR',savannah:'USSAV',charleston:'USCHS',norfolk:'USORF',miami:'USMIA',houston:'USHOU','new orleans':'USMSY','los angeles':'USLAX',losangeles:'USLAX','long beach':'USLGB',longbeach:'USLGB',oakland:'USOAK',seattle:'USSEA',tacoma:'USTAC',
  vancouver:'CAVAN','prince rupert':'CAPRR',chicago:'USCHI',dallas:'USDAL','kansas city':'USMCI',memphis:'USMEM',atlanta:'USATL',toronto:'CAYYZ',montreal:'CAMTR',
  sydney:'AUSYD',melbourne:'AUMEL',brisbane:'AUBNE',fremantle:'AUFRE',auckland:'NZAKL',tauranga:'NZTRG',
  'panama city':'PAPTY',balboa:'PABLB',colon:'PAONX',manzanillo:'MXZLO','lazaro cardenas':'MXLZC',santos:'BRSSZ','buenos aires':'ARBUE',cartagena:'COCTG',callao:'PHCAO',valparaiso:'CLVAP'
};

const locations=new Map();
for (const [key,value] of Object.entries(PLACES)){
  if(!value)continue;
  const entry={lat:value[0],lon:value[1],zh:value[2]};
  locations.set(normKey(key),entry);
  if(PORTS_CODE[key])locations.set(PORTS_CODE[key].toLowerCase(),entry);
}
export function place(name){
  const key=normKey(String(name||'').split(/[,，(（]/)[0]);
  return locations.get(key);
}
export const LBL={'上海':[13,2,'left'],'宁波':[-10,12,'right'],'苏州':[-10,-8,'right'],'舟山':[10,10,'left'],'釜山':[10,-10,'left'],'横滨':[9,15,'left'],'东京':[10,-8,'left'],'釜山港':[10,-10,'left'],
  '鹿特丹':[-10,14,'right'],'汉堡':[10,-8,'left'],'安特卫普':[-10,-8,'right'],'长滩':[-10,13,'right'],'洛杉矶':[10,-10,'left'],'奥克兰':[10,-12,'left'],'芝加哥':[10,-10,'left'],
  '纽约':[10,10,'left'],'萨凡纳':[10,10,'left'],'温哥华':[10,-10,'left'],'新加坡':[10,8,'left'],'巴生港':[-10,10,'right'],'杰贝阿里':[10,-6,'left'],'塞得港':[10,16,'left'],
  '热那亚':[10,-8,'left'],'悉尼':[10,14,'left'],'墨尔本':[10,12,'left'],'达累斯萨拉姆':[10,10,'left'],'香港':[12,6,'left'],'蛇口':[-10,10,'right'],'厦门':[10,8,'left'],'青岛':[10,-8,'left'],'天津':[10,-6,'left']};
