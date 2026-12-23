'use strict';
(() => {
 const $=id=>document.getElementById(id), paths={catalog:'post-finder/catalog.json',locations:'post-finder/locations.json',archive:'post-finder/archive-routes.json'};
 const labels={start:'תחילת מסלול',finish:'סיום מסלול',navigation:'נקודת ניווט',linked_site:'מיקום נוסף',site:'מיקום אתר'};
 const sources=['Israel Hiking','Garmin','Mapeak','Hashamba','AllTrails','GPX','אחר'];
 const copy=v=>JSON.parse(JSON.stringify(v));
 const elem=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
 const button=(text,handler,cls)=>{const b=elem('button',text,cls);b.type='button';b.onclick=handler;return b};
 const status=s=>$('raStatus').textContent=s;
 let state=null,original=null,shas={},livePosts=[],selection=null,draft=null,dirty=false,loading=false,saving=false,changed=new Set(),uploads=new Map(),map=null,pinLayer=null,activePin=null;
 let mapObserver=null,mapResizeFrame=0,trackLayer=null,extractController=null,startCandidates=[],visibleRows=[],bulkController=null,bulkSeen=new Set(),bulkResults=[];
 function absoluteHttp(s){try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password}catch{return false}}
 function validGpxUrl(s){return absoluteHttp(s)||(/^gpx\/[a-zA-Z0-9_.\/-]+\.gpx$/i.test(s)&&!s.split('/').includes('..')&&!s.includes('//'))}
 function sourceKey(url){try{const u=new URL(url),h=u.hostname.toLowerCase().replace(/^www\./,''),p=u.pathname.replace(/\/$/,'');if(h==='connect.garmin.com'){const m=p.match(/\/(course|activity)\/(\d+)/);if(m)return h+'/'+m[1]+'/'+m[2]}if(h==='israelhiking.osm.org.il'||h==='mapeak.com'){const m=p.match(/\/share\/([^/]+)/);if(m)return h+'/share/'+m[1]}return h+p+(u.search||'')}catch{return url}}
 function wpKey(url){try{const u=new URL(url);if(u.hostname!=='runningandabitofhistory.wordpress.com')return null;return u.searchParams.get('p')?'id:'+u.searchParams.get('p'):decodeURIComponent(u.pathname).replace(/\/$/,'').toLowerCase()}catch{return null}}
 function decodeContent(x){if(x.encoding!=='base64'||typeof x.content!=='string')throw Error('לא ניתן לקרוא את קובץ המאגר.');return new TextDecoder().decode(Uint8Array.from(atob(x.content.replace(/\s/g,'')),c=>c.charCodeAt(0)))}
 function isPoint(p){return (p.types||[]).includes('נקודה בזמן')||(p.categories||[]).includes(130391852)}
 function isRoute(p){return !isPoint(p)&&((p.types||[]).some(t=>['מסלול ריצה','מסלול היסטורי','מסלול בתכנון','ריצה בחו״ל'].includes(t))||p.routeLinks?.length||state.locations.records[p.id]?.gpx?.length)}
 function posts(){const byId=new Map(state.catalog.posts.map(p=>[String(p.id),p]));for(const p of livePosts){if(!byId.has(String(p.id)))byId.set(String(p.id),p)}return [...byId.values()].filter(p=>!isPoint(p))}
 function getPost(id){return posts().find(p=>String(p.id)===String(id))}
 function findRecord(s){return s.kind==='post'?getPost(s.id):state.archive.routes.find(r=>r.id===s.id)}
 function currentDraftId(){return selection?.kind+':'+selection?.id}
 function mark(){dirty=true;updateButtons()}
 function updateButtons(){
  $('raBulkExtract').disabled=!state||dirty||loading||saving||!!bulkController||bulkResults.length>0;
  $('raBulkReset').disabled=!!bulkController||!!bulkResults.length;
  $('raSave').disabled=!state||!changed.size||dirty||loading||saving;
  $('raBackup').disabled=!original||loading||saving;
  $('raReload').disabled=loading||saving;
  $('raNew').disabled=!state||loading||saving;
  $('raRefreshPosts').disabled=!state||loading||saving;
  $('raForm').querySelectorAll('button,input,select').forEach(el=>{el.disabled=loading||saving});
 }
 function field(parent,label,value,handler,opts={}){
  const wrap=elem('label',label),el=opts.options?elem('select'):elem('input');
  if(opts.options){for(const x of opts.options){const opt=elem('option',x[1]);opt.value=x[0];el.append(opt)}}else{el.type=opts.type||'text';if(opts.placeholder)el.placeholder=opts.placeholder;if(opts.type==='number')el.step='any';if(opts.min!=null)el.min=opts.min;if(opts.max!=null)el.max=opts.max}
  el.value=value??'';if(opts.readOnly)el.readOnly=true;el.addEventListener('input',()=>{handler(el.value);mark()});wrap.append(el);parent.append(wrap);return el;
 }
 function formHead(text,sub){const head=elem('div',null,'row-actions');head.append(elem('strong',text),sub);return head}
 function radio(text,group,checked,handler){const label=elem('label',null,'radio-label'),r=elem('input');r.type='radio';r.name=group;r.checked=checked;r.onchange=()=>{if(r.checked){handler();mark()}};label.append(r,document.createTextNode(' '+text));return label}
 function confirmRemove(what){return confirm('להסיר '+what+' מהגרסה המקומית? הנתון המקורי נשמר בהיסטוריית Git ובגיבוי.')}
 function renderList(){
  if(!state)return;const q=$('raSearch').value.trim().toLowerCase(),f=$('raFilter').value;
  const all=[...posts().filter(p=>f==='other'||isRoute(p)).map(p=>({kind:'post',id:String(p.id),title:p.title,sub:'פוסט · '+p.id,search:[p.url,...(p.routeLinks||[]).map(l=>l.url)].join(' ')})),
    ...state.archive.routes.map(r=>({kind:'archive',id:r.id,title:r.title,sub:r.status==='standalone'?'מסלול ללא פוסט':r.status==='linked'?'מסלול מקושר לפוסט':'פוסט קשור',search:[...(r.regions||[]),...(r.routeLinks||[]).map(l=>l.url),...(r.post_ids||[])].join(' ')}))];
  const rows=all.filter(r=>(f==='missing'&&!hasStart(r)||f==='all'||f==='other'&&r.kind==='post'||f==='post'&&r.kind==='post'||f==='archive'&&r.kind==='archive'||f==='standalone'&&r.kind==='archive'&&findRecord(r).status==='standalone')&&[r.title,r.id,r.search].join(' ').toLowerCase().includes(q)).sort((a,b)=>a.title.localeCompare(b.title,'he'));
  visibleRows=rows;$('raBulkTools').hidden=f!=='missing';
  $('raCount').textContent=rows.length+' רשומות';$('raList').replaceChildren();
  for(const r of rows){const b=button(null,()=>choose(r), 'item'+(currentDraftId()===r.kind+':'+r.id?' active':''));b.append(elem('strong',r.title),elem('span',r.sub));$('raList').append(b)}
 }
 function hasStart(row){const r=findRecord(row),loc=row.kind==='post'?state.locations.records[r.id]:r;return (loc?.locations||[]).some(p=>p.role==='start'&&coords(p))}
 function canLeave(){return !dirty||confirm('יש עריכה שלא הוחלה על הרשומה. לעבור ולוותר עליה?')}
 function choose(row,force=false){
  if(loading||saving||!state||(!force&&!canLeave()))return;
  const r=findRecord(row);if(!r){status('הרשומה אינה זמינה.');return}
  resetExtraction();selection={kind:row.kind,id:String(row.id)};
  const loc=row.kind==='post'?state.locations.records[r.id]||{}:r;
  draft={record:copy(r),links:copy(r.routeLinks||[]),pins:copy(loc.locations||[]),gpx:copy(loc.gpx||[]),postIds:(r.post_ids||[]).join(', '),relation:r.status||'standalone',regions:(r.regions||[]).join(', '),distances:(r.distances_km||[]).join(', ')};
  draft.preferredLink=draft.links.find(l=>l.url===r.preferred_route_url)||null;
  draft.preferredGpx=draft.gpx.find(g=>g.url===loc.preferred_gpx_url)||null;
  activePin=null;dirty=false;$('raForm').hidden=false;$('raWelcome').hidden=true;
  $('raTitle').textContent=r.title;$('raKind').textContent=row.kind==='post'?'פוסט קיים':r.status==='standalone'?'מסלול עצמאי':'מסלול ארכיון';
  $('raIdentity').replaceChildren(document.createTextNode('מזהה: '+r.id));
  if(row.kind==='post'&&absoluteHttp(r.url)){const a=elem('a','פתיחת פוסט ציבורי');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';$('raIdentity').append(a)}
  $('raArchiveFields').hidden=row.kind!=='archive';$('raName').required=row.kind==='archive';
  $('raName').value=r.title||'';$('raRegions').value=draft.regions;$('raDistances').value=draft.distances;$('raRelation').value=draft.relation;$('raPostIds').value=draft.postIds;
  renderLinks();renderPins();renderGpx();showMap(true);renderList();updateButtons();
 }
 function newRoute(){
  if(!state||!canLeave())return;
  const id='route-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
  // New records are staged only after validation and Apply, not on this click.
  resetExtraction();selection={kind:'archive',id};draft={record:{id,title:'',source:'manual',status:'standalone',post_ids:[],regions:[],distances_km:[],routeLinks:[]},links:[],pins:[],gpx:[],preferredLink:null,preferredGpx:null,postIds:'',relation:'standalone',regions:'',distances:''};
  activePin=null;dirty=true;$('raForm').hidden=false;$('raWelcome').hidden=true;$('raTitle').textContent='מסלול עצמאי חדש';$('raKind').textContent='טרם נשמר';$('raIdentity').textContent='מזהה: '+id;$('raArchiveFields').hidden=false;$('raName').required=true;
  for(const x of ['raName','raRegions','raDistances','raPostIds'])$(x).value='';$('raRelation').value='standalone';renderLinks();renderPins();renderGpx();showMap(true);renderList();updateButtons();$('raName').focus();
 }
 function renderLinks(){
  const c=$('raLinks');c.replaceChildren();
  for(let i=0;i<draft.links.length;i++){const link=draft.links[i],d=elem('div',null,'route-row'),row=elem('div',null,'row');
   d.append(formHead('קישור '+(i+1),button('הסר',()=>{if(confirmRemove('את הקישור')){if(draft.preferredLink===link)draft.preferredLink=null;draft.links.splice(i,1);mark();renderLinks()}},'danger')),row);
   field(row,'ספק',link.platform,v=>link.platform=v,{placeholder:sources.join(' / ')});field(row,'כתובת מסלול (http/https)',link.url,v=>link.url=v,{type:'url'});
   row.append(radio('מועדף','raPreferredLink',draft.preferredLink===link,()=>draft.preferredLink=link));d.append(button('חלץ התחלה מקישור זה',()=>extractStarts(link)));c.append(d)
  }
  if(!draft.links.length)c.append(elem('small','טרם הוגדר קישור מסלול.'));
 }
 function renderPins(){
  const c=$('raPins');c.replaceChildren();
  for(let i=0;i<draft.pins.length;i++){
   const pin=draft.pins[i],d=elem('div',null,'route-row'),a=elem('div',null,'row'),b=elem('div',null,'row');
   d.append(formHead('מיקום '+(i+1),button('הסר',()=>{if(confirmRemove('את המיקום')){if(activePin===pin)activePin=null;draft.pins.splice(i,1);mark();renderPins();refreshMap()}},'danger')),a,b);
   field(a,'תפקיד',pin.role||'navigation',v=>{pin.role=v;manualPin(pin)},{options:Object.entries({...labels,...(pin.role&&!labels[pin.role]?{[pin.role]:pin.role}:{})})});
   field(a,'שם / תיאור',pin.label||'',v=>pin.label=v);field(a,'אזור',pin.region||'',v=>pin.region=v);
   field(b,'קו רוחב',pin.lat,v=>{pin.lat=v;manualPin(pin);refreshMap()},{type:'number',min:-90,max:90});field(b,'קו אורך',pin.lon,v=>{pin.lon=v;manualPin(pin);refreshMap()},{type:'number',min:-180,max:180});
   field(b,'מקור (URL, אופציונלי)',pin.source||'',v=>{pin.source=v;manualPin(pin)},{type:'url'});
   d.append(radio('בחרו על המפה','raActivePin',activePin===pin,()=>{activePin=pin;refreshMap(true)}));c.append(d)
  }
  if(!draft.pins.length)c.append(elem('small','אין מיקום מתועד. הוסיפו מיקום או לחצו על המפה.'));
 }
 function renderGpx(){
  const c=$('raGpx');c.replaceChildren();
  for(let i=0;i<draft.gpx.length;i++){
   const g=draft.gpx[i],d=elem('div',null,'route-row'),a=elem('div',null,'row'),b=elem('div',null,'row');
   d.append(formHead('תוואי '+(i+1)+(uploads.has('post-finder/'+g.url)?' · קובץ בהמתנה':''),
    button('הסר קישור',()=>{if(confirmRemove('את הקישור ל-GPX (הקובץ עצמו לא יימחק)')){if(draft.preferredGpx===g)draft.preferredGpx=null;draft.gpx.splice(i,1);mark();renderGpx()}},'danger')),a,b);
   field(a,'כותרת התוואי',g.label||'',v=>g.label=v);field(a,'קובץ GPX / כתובת (גיבוי מקומי או URL)',g.url||'',v=>g.url=v);
   field(b,'מרחק בק״מ (רק אם ידוע)',g.distance_km??'',v=>g.distance_km=v,{type:'number',min:0});
   field(b,'מקור מסלול (URL או תיאור)',g.source||'',v=>g.source=v);d.append(button('חלץ התחלה מה-GPX',()=>extractStarts(null,g)));b.append(radio('GPX מועדף','raPreferredGpx',draft.preferredGpx===g,()=>draft.preferredGpx=g));c.append(d)
  }
  if(!draft.gpx.length)c.append(elem('small','אין קובץ GPX שמור לרשומה זו.'));
 }
 function coords(pin){const lat=pin.lat===''||pin.lat==null?NaN:Number(pin.lat),lon=pin.lon===''||pin.lon==null?NaN:Number(pin.lon);return Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180?[lat,lon]:null}
 function manualPin(pin){pin.precision='manual_coordinate';delete pin.distance_m}
 function mapVisible(){return !!draft&&!$('routePanel').hidden&&!$('raForm').hidden&&$('raMap').clientWidth>0&&$('raMap').clientHeight>0}
 function scheduleResize(fit=false){
  if(!map||!mapVisible())return;
  if(mapResizeFrame)cancelAnimationFrame(mapResizeFrame);
  mapResizeFrame=requestAnimationFrame(()=>{mapResizeFrame=0;if(!mapVisible())return;map.invalidateSize({pan:true,animate:false,debounceMoveend:true});if(fit)refreshMap(true)});
 }
 function initMap(){
  if(map||!window.L||!mapVisible())return;
  try{
   map=L.map('raMap').setView([31.7,35.0],8);
   const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
   tiles.on('tileerror',()=>$('raMapStatus').textContent='חלק מאריחי המפה לא נטענו. אפשר להתקרב שוב, או להזין קואורדינטות ידנית.');
   tiles.on('load',()=>$('raMapStatus').textContent='');
   pinLayer=L.layerGroup().addTo(map);trackLayer=L.layerGroup().addTo(map);
   map.on('click',e=>{if(!draft||!getAdminToken()||loading||saving)return;if(!activePin){activePin={role:'navigation',label:'נקודת ניווט',region:'',lat:'',lon:''};draft.pins.push(activePin)}activePin.lat=Number(e.latlng.lat.toFixed(6));activePin.lon=Number(e.latlng.lng.toFixed(6));manualPin(activePin);mark();renderPins();refreshMap()});
   if(typeof ResizeObserver!=='undefined'){mapObserver=new ResizeObserver(()=>scheduleResize());mapObserver.observe($('raMap'))}
  }catch(e){$('raMapStatus').textContent='המפה אינה זמינה כרגע. אפשר להזין קואורדינטות ידנית.'}
 }
 function showMap(fit=false){if(!window.L){$('raMapStatus').textContent='ספריית המפה לא נטענה. אפשר להזין קואורדינטות ידנית.';return}initMap();if(map){refreshMap(fit);scheduleResize(fit)}}
 function expandMap(expanded){
  const frame=$('raMapFrame'),btn=$('raExpandMap');frame.classList.toggle('expanded',expanded);btn.setAttribute('aria-expanded',String(expanded));btn.textContent=expanded?'✕ חזרה לגודל רגיל':'⛶ הגדלת מפה';scheduleResize();setTimeout(()=>scheduleResize(),80);
 }
 function refreshMap(fit=false){
  if(!map||!pinLayer||!draft||!mapVisible())return;
  pinLayer.clearLayers();const ps=[];
  for(const pin of draft.pins){const c=coords(pin);if(!c)continue;ps.push(c);const m=L.circleMarker(c,{radius:pin===activePin?9:6,fillColor:pin===activePin?'#985333':'#426954',color:'#fff',weight:2,fillOpacity:1,bubblingMouseEvents:false}).addTo(pinLayer);m.on('click',()=>{activePin=pin;renderPins();refreshMap()});m.bindTooltip(elem('span',pin.label||labels[pin.role]||'מיקום'))}
  $('raMapHint').textContent=activePin?'עריכת '+(activePin.label||labels[activePin.role]||'מיקום')+' - לחצו על המפה':'לחיצה על המפה תוסיף נקודת ניווט';
  if(fit&&ps.length){map.invalidateSize({pan:false});if(ps.length===1)map.setView(ps[0],14);else map.fitBounds(L.latLngBounds(ps),{padding:[30,30],maxZoom:15})}else if(fit&&!ps.length){map.invalidateSize({pan:false});map.setView([31.7,35.0],8)}
 }
 function resetExtraction(){
  extractController?.abort();extractController=null;startCandidates=[];$('raStartCandidates').hidden=true;$('raStartCandidates').replaceChildren();$('raExtractStatus').textContent='';$('raCancelExtract').hidden=true;$('raExtract').disabled=false;if(trackLayer)trackLayer.clearLayers();if($('raMapFrame').classList?.contains('expanded'))expandMap(false);
 }
 function candidateGpx(g){
  if(!g?.url)return null;
  if(/^gpx\/[a-zA-Z0-9_.\/-]+\.gpx$/i.test(g.url)&&!g.url.split('/').includes('..')&&!g.url.includes('//')){
   const source=new URL('../post-finder/'+g.url,location.href).href;
   return {source,provider:'GPX',url:source,format:'gpx',raw:uploads.get('post-finder/'+g.url)}
  }
  return RouteStart.candidate(g)||null;
 }
 function sourcesFor(link,gpx,record=draft){
  if(link)return [RouteStart.candidate(link)].filter(Boolean);
  if(gpx)return [candidateGpx(gpx)].filter(Boolean);
  const candidates=[candidateGpx(record.preferredGpx),RouteStart.candidate(record.preferredLink||{}),...record.gpx.map(candidateGpx),...record.links.map(RouteStart.candidate)].filter(Boolean);
  // Read the preferred source first; do not try the same link twice.
  return candidates.filter((c,i)=>candidates.findIndex(x=>x.url===c.url)===i);
 }
 function stageStart(t){
  if(!draft||!getAdminToken())return;
  const [lat,lon]=t.start;
  const old=draft.pins.find(p=>p.role==='start'&&coords(p)&&Math.abs(Number(p.lat)-lat)<0.00001&&Math.abs(Number(p.lon)-lon)<0.00001);
  if(old){activePin=old;renderPins();refreshMap(true);return false}
  const blank=draft.pins.find(p=>p.role==='start'&&(p.lat===''||p.lat==null)&&(p.lon===''||p.lon==null));
  const pin=blank||{role:'start',region:''};if(!blank)draft.pins.push(pin);
  Object.assign(pin,{lat,lon,label:t.name?'תחילת מסלול - '+t.name:'תחילת מסלול',precision:t.precision,source:t.source||''});
  activePin=pin;mark();renderPins();showMap(true);return true
 }
 function previewStart(t){
  showMap();if(!map||!trackLayer)return;trackLayer.clearLayers();
  for(const line of t.geometry)if(line.length>1)L.polyline(line,{color:'#985333',weight:4,opacity:.85,interactive:false}).addTo(trackLayer);
  L.circleMarker(t.start,{radius:9,color:'#fff',weight:2,fillColor:'#25844e',fillOpacity:1,interactive:false}).addTo(trackLayer);
  const points=t.geometry.flat();map.fitBounds(L.latLngBounds(points),{padding:[24,24],maxZoom:15});$('raMapHint').textContent='תצוגה מקדימה - '+t.name+' (לא נשמרה נקודה עד לאישור)';
 }
 function renderStarts(items){
  startCandidates=items;const container=$('raStartCandidates');container.replaceChildren();container.hidden=false;
  container.append(elem('strong',items.length===1?'נמצאה נקודת התחלה':'נמצאו '+items.length+' תוואים - בחרו את נקודות ההתחלה'));
  for(const t of items){
   const line=elem('div',null,'row'),label=elem('div',t.name+' · '+t.provider+' · '+t.start.join(', '),'candidate-label');
   line.append(label,button('צפה בתוואי',()=>{previewStart(t);$('raMapFrame').scrollIntoView({block:'nearest'})}),button('הוסף התחלה',()=>{$('raExtractStatus').textContent=stageStart(t)?'נקודת התחלה נוספה לעריכה המקומית. יש להחיל ולפרסם.':'נקודת ההתחלה כבר קיימת.'},'primary'));container.append(line)
  }
  if(items.length>1)container.append(button('הוסף את כל ההתחלות',()=>{let added=0;for(const t of items)if(stageStart(t))added++;$('raExtractStatus').textContent='נוספו '+added+' התחלות לעריכה המקומית. יש להחיל ולפרסם.'}));
 }
 async function extractStarts(link=null,gpx=null){
  if(!draft||loading||saving||!getAdminToken())return;
  const owner=draft;resetExtraction();const candidates=sourcesFor(link,gpx);
  if(!candidates.length){$('raExtractStatus').textContent='אין מקור נתמך לחילוץ ישיר. פתחו את הקישור אצל הספק, הורידו GPX והשתמשו בחילוץ מקובץ.';return}
  const controller=new AbortController();extractController=controller;$('raExtract').disabled=true;$('raCancelExtract').hidden=false;
  const failures=[];
  try{
   for(const c of candidates){
    if(controller.signal.aborted||draft!==owner||!getAdminToken())return;
    $('raExtractStatus').textContent='בודק את '+c.provider+'…';
    try{const items=await RouteStart.read(c,controller.signal);if(controller.signal.aborted||draft!==owner||!getAdminToken())return;renderStarts(items);$('raExtractStatus').textContent='נמצאו נתוני תוואי מ-'+c.provider+'. יש לאשר את נקודת ההתחלה לפני שמירה.'+(failures.length?' המקורות שלא היו זמינים: '+failures.join(', '):'');previewStart(items[0]);return}
    catch(e){if(controller.signal.aborted)return;failures.push(c.provider)}
   }
   if(draft===owner&&!controller.signal.aborted)$('raExtractStatus').textContent='לא התקבל תוואי נגיש מ-'+failures.join(', ')+'. Garmin וספקים אחרים עשויים לחייב כניסה או לחסום גישה מאתרים אחרים. הורידו GPX מהספק ובחרו חילוץ מקובץ.';
  }finally{if(extractController===controller){extractController=null;$('raExtract').disabled=false;$('raCancelExtract').hidden=true}}
 }
 async function extractFile(file){
  if(!file||!draft||!getAdminToken())return;const owner=draft;resetExtraction();
  if(!/\.gpx$/i.test(file.name)||file.size>5*1024*1024)throw Error('נדרש קובץ GPX עד 5MB.');
  const raw=await file.text();if(draft!==owner||!getAdminToken())return;
  const items=await RouteStart.read({raw,format:'gpx',source:'',provider:'GPX מקומי'});
  if(draft!==owner||!getAdminToken())return;renderStarts(items);previewStart(items[0]);$('raExtractStatus').textContent='נמצאו התחלות בקובץ המקומי. אישור ישמור רק את המיקום, לא את הקובץ.';
 }
 function bulkReset(){bulkController?.abort();bulkController=null;bulkSeen.clear();bulkResults=[];$('raBulkResults').replaceChildren();$('raBulkResults').hidden=true;$('raBulkCancel').hidden=true;$('raBulkStatus').textContent='';updateButtons()}
 function bulkRender(){
  const box=$('raBulkResults');box.replaceChildren();box.hidden=!bulkResults.length;
  if(!bulkResults.length){updateButtons();return}
  for(const result of bulkResults){const label=elem('label'),check=elem('input');check.type='checkbox';check.checked=result.checked;check.onchange=()=>result.checked=check.checked;label.append(check,document.createTextNode(' '+result.row.title+' · '+result.item.provider+' · '+result.item.start.join(', ')));box.append(label)}
  box.append(button('החל על המסלולים שסומנו',()=>{
   if(dirty||saving||loading||!state||!getAdminToken()){ $('raBulkStatus').textContent='יש לסיים את עריכת הרשומה הנוכחית תחילה.';return}
   let added=0;
   for(const result of bulkResults.filter(x=>x.checked)){
    const row=result.row,r=findRecord(row);if(!r||hasStart(row))continue;
    const t=result.item,loc=row.kind==='post'?(state.locations.records[r.id]||{}):r,pins=loc.locations||[],pin={role:'start',label:'תחילת מסלול - '+t.name,region:'',lat:t.start[0],lon:t.start[1],precision:t.precision,source:t.source};
    const blank=pins.findIndex(p=>p.role==='start'&&(p.lat===''||p.lat==null)&&(p.lon===''||p.lon==null));
    const next=[...pins];if(blank>=0)next[blank]={...next[blank],...pin};else next.push(pin);
    if(row.kind==='post'){state.locations.records[r.id]={...loc,locations:next};changed.add('locations')}else{r.locations=next;changed.add('archive')}added++;
   }
   bulkResults=[];bulkRender();if(selection&&findRecord(selection))choose(selection,true);renderList();updateButtons();$('raBulkStatus').textContent='נוספו '+added+' התחלות לעריכה המקומית. גיבוי ופרסום עדיין נדרשים.';
  },'primary'),button('דלג על התוצאות',()=>{bulkResults=[];bulkRender();$('raBulkStatus').textContent='התוצאות לא נשמרו. אפשר להמשיך לסבב הבא.'}));
  updateButtons();
 }
 async function scanMissing(){
  if(!state||dirty||loading||saving||bulkController||bulkResults.length||!getAdminToken())return;
  const rows=visibleRows.filter(r=>!hasStart(r)&&!bulkSeen.has(r.kind+':'+r.id)&&(r.kind==='archive'||state.catalog.posts.some(p=>String(p.id)===String(r.id)))).slice(0,10);
  if(!rows.length){$('raBulkStatus').textContent='אין עוד רשומות שלא נבדקו במסנן הנוכחי. אפשר לאפס את הסריקה.';return}
  const controller=new AbortController();bulkController=controller;$('raBulkCancel').hidden=false;updateButtons();let done=0,multiple=0,failed=0;
  try{
   // Keep requests sequential, limit the number of records per explicit scan.
   for(const row of rows){
    if(controller.signal.aborted||!getAdminToken()||bulkController!==controller)return;
    const r=findRecord(row),loc=row.kind==='post'?state.locations.records[r.id]||{}:r;
    const links=r.routeLinks||[],gpx=loc.gpx||[],record={links,gpx,preferredLink:links.find(l=>l.url===r.preferred_route_url),preferredGpx:gpx.find(g=>g.url===loc.preferred_gpx_url)};
    $('raBulkStatus').textContent='בודק '+(done+1)+' מתוך '+rows.length+' - '+row.title;
    let items=null;
    for(const c of sourcesFor(null,null,record)){try{items=await RouteStart.read(c,controller.signal);break}catch{if(controller.signal.aborted)return}}
    if(controller.signal.aborted||bulkController!==controller)return;
    bulkSeen.add(row.kind+':'+row.id);done++;
    if(items?.length===1)bulkResults.push({row,item:items[0],checked:true});else if(items?.length>1)multiple++;else failed++;
   }
  }finally{
   if(bulkController===controller){bulkController=null;$('raBulkCancel').hidden=true;bulkRender();$('raBulkStatus').textContent=(controller.signal.aborted?'הסריקה נעצרה. ':'')+'נבדקו '+done+'; נמצאו '+bulkResults.length+' התחלות חד־משמעיות; '+multiple+' רשומות עם כמה תוואים לבחירה ידנית; '+failed+' ללא מקור נגיש. יש לאשר את התוצאות לפני פרסום.';updateButtons()}
  }
 }
 function readInput(){
  const old=draft.record;
  const links=draft.links.map(l=>{const url=String(l.url||'').trim();if(!absoluteHttp(url))throw Error('קישור לא תקין: יש להזין כתובת http/https מלאה.');return {...l,platform:String(l.platform||'').trim()||'מסלול',url}});
  if(new Set(links.map(l=>sourceKey(l.url))).size!==links.length)throw Error('נמצא קישור מסלול כפול בתוך הרשומה.');
  const pins=draft.pins.map(p=>{const c=coords(p);if(!c)throw Error('יש למלא קו רוחב וקו אורך תקינים בכל מיקום.');const n={...p,lat:c[0],lon:c[1],role:p.role||'navigation',label:String(p.label||labels[p.role]||'מיקום').trim(),region:String(p.region||'').trim()};if(p.source&&!absoluteHttp(p.source))throw Error('מקור מיקום חייב להיות URL תקין או ריק.');if(!p.source)delete n.source;const oldPins=selection.kind==='post'?state.locations.records[old.id]?.locations||[]:old.locations||[];const known=oldPins.some(o=>o.lat===n.lat&&o.lon===n.lon&&o.role===n.role);if(!known){if(!['route_start_gpx','route_start_geometry'].includes(n.precision))n.precision='manual_coordinate';delete n.distance_m}return n});
  const gpx=draft.gpx.map(g=>{const url=String(g.url||'').trim();if(!validGpxUrl(url))throw Error('כתובת GPX לא תקינה. השתמשו בכתובת ציבורית או בנתיב gpx/…gpx.');const distance=g.distance_km===''||g.distance_km==null?null:Number(g.distance_km);if(distance!==null&&(!Number.isFinite(distance)||distance<0))throw Error('מרחק GPX לא תקין.');const n={...g,url,label:String(g.label||'').trim()};const prior=selection.kind==='post'?state.locations.records[draft.record.id]?.gpx||[]:draft.record.gpx||[];const same=prior.some(x=>x.url===url)||uploads.has('post-finder/'+url);if(!same){delete n.nearby_points;delete n.point_count;delete n.track_kind;delete n.provider;}if(distance!==null)n.distance_km=distance;else delete n.distance_km;return n});
  if(new Set(gpx.map(g=>g.url)).size!==gpx.length)throw Error('קישור GPX כפול.');
  const preferredLink=draft.preferredLink?String(draft.preferredLink.url||'').trim():null,preferredGpx=draft.preferredGpx?String(draft.preferredGpx.url||'').trim():null;
  return {links,pins,gpx,preferredLink,preferredGpx};
 }
 function parsePosts(text){
  if(!text.trim())return [];
  const ids=[];for(const raw of text.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean)){
   let post=/^\d+$/.test(raw)?getPost(raw):posts().find(p=>wpKey(p.url)===wpKey(raw)||wpKey(raw)==='id:'+p.id);
   if(!post)throw Error('לא נמצא פוסט ציבורי מתאים: '+raw+'. אפשר לרענן את רשימת הפוסטים.');
   if(!ids.includes(post.id))ids.push(post.id)
  }return ids;
 }
 function apply(){
  if(!draft||!state||!getAdminToken())return;
  const current=readInput();const old=draft.record,kind=selection.kind;
  const previousLinks=(old.routeLinks||[]).map(l=>sourceKey(l.url)),newKeys=current.links.map(l=>sourceKey(l.url)).filter(k=>!previousLinks.includes(k));
  const collisions=[];
  for(const r of [...state.catalog.posts,...state.archive.routes]){
   if(String(r.id)===String(old.id))continue;
   if((r.routeLinks||[]).some(l=>newKeys.includes(sourceKey(l.url))))collisions.push(r.title)
  }
  if(collisions.length&&!confirm('קישור זה כבר קיים גם ב: '+[...new Set(collisions)].slice(0,5).join(', ')+'\nהאם לשמור את הקשר בכל זאת? לא יימחקו הרשומות הקיימות.'))return;
  if(kind==='post'){
   const id=old.id;const idx=state.catalog.posts.findIndex(p=>String(p.id)===String(id));const rec={...old,routeLinks:current.links};
   if(current.preferredLink)rec.preferred_route_url=current.preferredLink;else delete rec.preferred_route_url;
   const loc={...(state.locations.records[id]||{}),locations:current.pins,gpx:current.gpx};if(current.preferredGpx)loc.preferred_gpx_url=current.preferredGpx;else delete loc.preferred_gpx_url;
   if(idx<0)state.catalog.posts.push(rec);else state.catalog.posts[idx]=rec;state.locations.records[id]=loc;
   changed.add('catalog');changed.add('locations')
  }else{
   const title=$('raName').value.trim();if(!title)throw Error('נדרש שם מסלול.');
   if(!current.links.length&&!current.gpx.length)throw Error('נדרש לפחות קישור מסלול או קובץ GPX.');
   const relation=$('raRelation').value,ids=parsePosts($('raPostIds').value);
   if(relation==='standalone'&&ids.length)throw Error('למסלול ללא פוסט יש להשאיר את שדה הפוסטים ריק.');
   if(relation!=='standalone'&&!ids.length)throw Error('בחרו לפחות פוסט קיים עבור הקשר.');
   if(relation==='linked'&&!ids.some(id=>{const post=getPost(id),keys=new Set([...(post.routeLinks||[]).map(l=>sourceKey(l.url)),...(state.locations.records[id]?.gpx||[]).filter(g=>absoluteHttp(g.source)).map(g=>sourceKey(g.source))]);return current.links.some(l=>keys.has(sourceKey(l.url)))}))throw Error('לא נמצא קישור מסלול זהה בפוסט. בחרו "פוסט קשור" כאשר התוואי אינו מאומת.');
   const distances=$('raDistances').value.trim()?$('raDistances').value.split(/[,;]+/).map(v=>Number(v.trim())):[];
   if(distances.some(v=>!Number.isFinite(v)||v<=0))throw Error('המרחקים צריכים להיות מספרים חיוביים המופרדים בפסיקים.');
   const record={...old,title,status:relation,post_ids:ids,regions:$('raRegions').value.split(/[,;]+/).map(x=>x.trim()).filter(Boolean),distances_km:[...new Set(distances)],routeLinks:current.links,locations:current.pins,gpx:current.gpx};
   if(current.preferredLink)record.preferred_route_url=current.preferredLink;else delete record.preferred_route_url;if(current.preferredGpx)record.preferred_gpx_url=current.preferredGpx;else delete record.preferred_gpx_url;
   const i=state.archive.routes.findIndex(r=>r.id===old.id);if(i<0)state.archive.routes.push(record);else state.archive.routes[i]=record;changed.add('archive')
  }
  dirty=false;status('הרשומה עודכנה מקומית. פרסום נדרש כדי להעלות את השינויים לאתר.');choose(selection,true);updateButtons();
 }
 function xmlChildren(el,name){return [...el.getElementsByTagNameNS('*',name)]}
 const rad=x=>x*Math.PI/180;
 function km(a,b){const dlat=rad(b[0]-a[0]),dlon=rad(b[1]-a[1]);const h=Math.sin(dlat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dlon/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)))}
 async function readGpx(file){
  if(!file||!draft)return;if(!/\.gpx$/i.test(file.name)||file.size>5*1024*1024)throw Error('נדרש קובץ GPX עד 5MB.');
  const owner=draft;const raw=await file.text();if(draft!==owner||!getAdminToken())return;if(/<!DOCTYPE/i.test(raw))throw Error('GPX עם DOCTYPE אינו נתמך.');const doc=new DOMParser().parseFromString(raw,'application/xml');if(doc.querySelector('parsererror')||doc.documentElement.localName!=='gpx')throw Error('הקובץ אינו GPX תקין.');
  const tracks=xmlChildren(doc,'trk'),routes=xmlChildren(doc,'rte'),sections=[...xmlChildren(doc,'trkseg'),...routes];let count=0,sum=0,usable=false;
  for(const seg of sections){const pts=xmlChildren(seg,seg.localName==='rte'?'rtept':'trkpt').map(x=>[x.hasAttribute('lat')&&x.getAttribute('lat').trim()!==''?Number(x.getAttribute('lat')):NaN,x.hasAttribute('lon')&&x.getAttribute('lon').trim()!==''?Number(x.getAttribute('lon')):NaN]);if(pts.some(p=>!p.every(Number.isFinite)||Math.abs(p[0])>90||Math.abs(p[1])>180))throw Error('קואורדינטות לא תקינות ב-GPX.');if(pts.length>1)usable=true;count+=pts.length;for(let i=1;i<pts.length;i++)sum+=km(pts[i-1],pts[i]);}
  if(count<2||!usable||!sections.length)throw Error('נדרש תוואי GPX המכיל נקודות מסלול.');
  const stem=file.name.replace(/\.gpx$/i,'').replace(/[^a-zA-Z0-9_-]/g,'-').replace(/-+/g,'-').slice(0,40)||'track';
  const id=String(selection.id).replace(/[^a-zA-Z0-9_-]/g,'-'),url='gpx/'+id+'-'+Date.now().toString(36)+'-'+stem+'.gpx';
  uploads.set('post-finder/'+url,raw);
  const variants=tracks.length+routes.length,entry={url,label:file.name.replace(/\.gpx$/i,'')+(variants>1?' ('+variants+' תוואים)':''),source:'User-uploaded public GPX',track_kind:'user_uploaded_gpx',point_count:count};
  if(variants===1)entry.distance_km=Math.round(sum*100)/100;draft.gpx.push(entry);mark();renderGpx();try{resetExtraction();const c=candidateGpx(entry),items=await RouteStart.read(c);if(draft===owner&&getAdminToken()){renderStarts(items);previewStart(items[0]);$('raExtractStatus').textContent='נמצאו התחלות בקובץ שהועלה. ניתן להוסיף אותן לפני הפרסום.'}}catch{}status('הקובץ תקין והוכן להעלאה. יש להחיל את העריכה ולפרסם. קובץ עם מספר תוואים לא מקבל מרחק כולל של חלופות.');
 }
 async function loadAll(forceSelect=null){
  if(loading||!getAdminToken())return;loading=true;updateButtons();status('טוען גרסה עקבית של שלושת קובצי המאגר…');
  try{
   const head=await adminGitHub('/git/ref/heads/main');const ref=head.object.sha;
   const values=await Promise.all(Object.entries(paths).map(async([k,p])=>[k,await adminGitHub('/contents/'+p+'?ref='+ref)]));
   const data={},newShas={};for(const [k,file] of values){data[k]=JSON.parse(decodeContent(file));newShas[k]=file.sha}
   if(!Array.isArray(data.catalog.posts)||!data.locations.records||!Array.isArray(data.archive.routes))throw Error('מבנה מאגר לא תקין.');
   resetExtraction();bulkReset();state=data;shas=newShas;original=copy(data);changed.clear();uploads.clear();draft=null;dirty=false;selection=null;$('raForm').hidden=true;$('raWelcome').hidden=false;
   renderList();status('נטענו '+data.catalog.posts.length+' פוסטים ו-'+data.archive.routes.length+' רשומות ארכיון.');loading=false;updateButtons();if(forceSelect&&findRecord(forceSelect))choose(forceSelect,true);
  }catch(e){status(e.message)}finally{loading=false;updateButtons()}
 }
 async function refreshPosts(){
  if(!state||loading||saving)return;
  loading=true;updateButtons();status('קורא רשימת פוסטים ציבוריים מ-WordPress…');
  try{const result=[];for(let i=1;i<=30;i++){const r=await fetch('https://public-api.wordpress.com/wp/v2/sites/runningandabitofhistory.wordpress.com/posts?per_page=100&page='+i+'&_fields=id,date,link,title,excerpt,categories',{credentials:'omit'});if(!r.ok){if(i>1&&r.status===400)break;throw Error('WordPress אינו זמין כרגע.')}const data=await r.json();if(!Array.isArray(data))throw Error('תגובה לא תקינה מ-WordPress.');result.push(...data);if(data.length<100)break}
   const plain=x=>new DOMParser().parseFromString(String(x||''),'text/html').body.textContent.trim();
   const routeTypes=c=>{const t=[];if(c.includes(130391852))return ['נקודה בזמן'];if(c.includes(775535362))t.push('מסלול בתכנון');if(c.includes(768297368)||c.some(x=>state.catalog.categories.find(k=>k.id===x)?.parent===768297368&&x!==780958475))t.push('מסלול היסטורי');if(c.includes(21304131))t.push('מסלול ריצה');if(c.includes(768297416))t.push('ריצה בחו״ל');return t.length?t:['מאמר']};
   livePosts=result.map(p=>({id:p.id,title:plain(p.title?.rendered),url:p.link,date:p.date.slice(0,10),excerpt:plain(p.excerpt?.rendered).slice(0,240),categories:p.categories||[],types:routeTypes(p.categories||[]),routeLinks:[],distance_km:null}));renderList();status('נטענו '+result.length+' פוסטים ציבוריים. פוסט חדש יתווסף לקטלוג רק בעת החלה של עריכה עליו.');
  }catch(e){status(e.message)}finally{loading=false;updateButtons()}
 }
 function referencedUploads(){
  const urls=new Set([...Object.values(state.locations.records).flatMap(r=>(r.gpx||[]).map(g=>'post-finder/'+g.url)),...state.archive.routes.flatMap(r=>(r.gpx||[]).map(g=>'post-finder/'+g.url))]);
  return [...uploads].filter(([path])=>urls.has(path));
 }
 async function publish(){
  if(!state||dirty||!changed.size||!getAdminToken()||loading||saving){status('יש להחיל תחילה את העריכה על הרשומה.');return}
  const files=referencedUploads();
  if(!confirm('לפרסם '+changed.size+' קובצי מאגר'+(files.length?' ו-'+files.length+' קובצי GPX':'')+' במאגר הציבורי? הגרסה הקודמת תישמר בהיסטוריית Git. ודאו שאין נתונים פרטיים.'))return;
  saving=true;updateButtons();status('בודק שלא פורסמו שינויים מקבילים…');
  try{
   const ref=await adminGitHub('/git/ref/heads/main'),head=ref.object.sha;
   const commit=await adminGitHub('/git/commits/'+head);
   const entries=[];
   for(const k of changed){const file=await adminGitHub('/contents/'+paths[k]+'?ref='+head);if(file.sha!==shas[k])throw Error('המאגר '+paths[k]+' השתנה מאז הטעינה. ייצאו גיבוי, ולאחר מכן טענו מחדש; השינויים שלכם לא נמחקו.');entries.push({path:paths[k],mode:'100644',type:'blob',content:JSON.stringify(state[k],null,2)+'\n'})}
   for(const [path,content] of files){let exists=false;try{await adminGitHub('/contents/'+path+'?ref='+head);exists=true}catch(e){if(e.status!==404)throw e}if(exists)throw Error('קובץ GPX בעל שם זה כבר קיים.');entries.push({path,mode:'100644',type:'blob',content})}
   const tree=await adminGitHub('/git/trees',{method:'POST',body:JSON.stringify({base_tree:commit.tree.sha,tree:entries})});
   const newCommit=await adminGitHub('/git/commits',{method:'POST',body:JSON.stringify({message:'Update curated route metadata and GPX',tree:tree.sha,parents:[head]})});
   await adminGitHub('/git/refs/heads/main',{method:'PATCH',body:JSON.stringify({sha:newCommit.sha,force:false})});
   const saved=selection;saving=false;changed.clear();uploads.clear();status('פורסם בהצלחה: '+newCommit.sha.slice(0,8)+'. הפריסה הציבורית תתעדכן ב-GitHub Pages.');await loadAll(saved);status('פורסם בהצלחה: '+newCommit.sha.slice(0,8)+'. הגרסה הקודמת נשמרה ב-Git.');
  }catch(e){status('לא הושלם הפרסום: '+e.message+' השינויים המקומיים נשמרו בזיכרון. ניתן לייצא גיבוי.')}finally{saving=false;updateButtons()}
 }
 function downloadBackup(){
  if(!original)return;const result={created_at:new Date().toISOString(),note:'Original data and staged local edits; no credentials.',original,staged:state,staged_gpx:Object.fromEntries(uploads)};const u=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'})),a=elem('a');a.href=u;a.download='route-admin-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);status('גיבוי מקורי ושינויים מקומיים יוצאו לקובץ.')}
 $('raSearch').oninput=renderList;$('raFilter').onchange=()=>{renderList();updateButtons()};$('raNew').onclick=newRoute;$('raRefreshPosts').onclick=refreshPosts;
 $('raBulkExtract').onclick=scanMissing;$('raBulkCancel').onclick=()=>bulkController?.abort();$('raBulkReset').onclick=bulkReset;
 $('raExtract').onclick=()=>extractStarts();$('raCancelExtract').onclick=()=>{resetExtraction();$('raExtractStatus').textContent='החילוץ בוטל.'};
 $('raStartFile').onchange=async e=>{try{await extractFile(e.target.files[0])}catch(err){$('raExtractStatus').textContent=err.message}finally{e.target.value=''}};
 $('raExpandMap').onclick=()=>expandMap(!$('raMapFrame').classList.contains('expanded'));
 $('raFitMap').onclick=()=>{if(trackLayer)trackLayer.clearLayers();showMap(true)};
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('raMapFrame').classList.contains('expanded'))expandMap(false)});
 window.addEventListener('admin-locked',()=>{resetExtraction();bulkReset()});
 $('raForm').onsubmit=e=>{e.preventDefault();try{apply()}catch(err){status(err.message)}};
 for(const id of ['raName','raRegions','raDistances','raRelation','raPostIds'])$(id).addEventListener('input',mark);
 $('raAddLink').onclick=()=>{draft.links.push({platform:'Mapeak',url:''});mark();renderLinks()};
 $('raClearPreferred').onclick=()=>{draft.preferredLink=null;mark();renderLinks()};
 $('raAddPin').onclick=()=>{activePin={role:'navigation',label:'נקודת ניווט',region:'',lat:'',lon:''};draft.pins.push(activePin);mark();renderPins();refreshMap()};
 $('raAddGpx').onclick=()=>{draft.gpx.push({url:'',label:'',source:''});mark();renderGpx()};
 $('raClearGpx').onclick=()=>{draft.preferredGpx=null;mark();renderGpx()};
 $('raUpload').onchange=async e=>{try{await readGpx(e.target.files[0])}catch(err){status(err.message)}finally{e.target.value=''}};
 $('raDiscard').onclick=()=>{if(!dirty||confirm('לבטל את העריכה הנוכחית שלא הוחלה?')){if(findRecord(selection))choose(selection,true);else{resetExtraction();selection=null;draft=null;dirty=false;$('raForm').hidden=true;$('raWelcome').hidden=false;renderList();updateButtons()}}};
 $('raSave').onclick=publish;$('raBackup').onclick=downloadBackup;$('raReload').onclick=()=>{if((dirty||changed.size)&&!confirm('שינויים מקומיים שטרם פורסמו יאבדו. רצוי לייצא גיבוי. להמשיך?'))return;loadAll()};
 window.addEventListener('admin-tab',e=>{if(e.detail!=='routes'){if($('raMapFrame').classList.contains('expanded'))expandMap(false);return}if(!state)loadAll();else{renderList();showMap(true);updateButtons()}});
 window.addEventListener('beforeunload',e=>{if(dirty||changed.size){e.preventDefault();e.returnValue=''}});
 updateButtons();
})();

