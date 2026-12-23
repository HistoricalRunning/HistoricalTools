'use strict';
// Read only the geometry of explicitly shared routes. No authentication data, waypoints,
// viewport centers, or geocoding guesses are used as route starts.
window.RouteStart=(()=>{
 const MAX=10*1024*1024;
 function coordinate(lat,lon){
  if(lat===null||lon===null||lat===undefined||lon===undefined||String(lat).trim()===''||String(lon).trim()==='')throw Error('קואורדינטות חסרות בתוואי.');
  lat=Number(lat);lon=Number(lon);
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw Error('קואורדינטות לא תקינות בתוואי.');
  return [Number(lat.toFixed(6)),Number(lon.toFixed(6))];
 }
 const children=(node,tag)=>[...node.children].filter(x=>x.localName===tag);
 function parseGpx(raw){
  if(raw.length>MAX||/<!DOCTYPE/i.test(raw))throw Error('קובץ GPX אינו נתמך.');
  const xml=new DOMParser().parseFromString(raw.replace(/^\uFEFF/,''),'application/xml'),root=xml.documentElement;
  if(xml.querySelector('parsererror')||root.localName!=='gpx')throw Error('לא התקבל קובץ GPX תקין.');
  const out=[];
  for(const child of [...root.children]){
   if(child.localName!=='trk'&&child.localName!=='rte')continue;
   const sections=child.localName==='trk'?children(child,'trkseg').map(x=>children(x,'trkpt')):[children(child,'rtept')];
   const points=sections.flat();
   if(points.length<2)continue;
   const geometry=sections.filter(s=>s.length).map(s=>s.map(pt=>coordinate(pt.getAttribute('lat'),pt.getAttribute('lon'))));
   out.push({name:children(child,'name')[0]?.textContent?.trim()||'תוואי '+(out.length+1),start:geometry[0][0],geometry});
  }
  if(!out.length)throw Error('בקובץ אין תוואי עם נקודת התחלה. נקודות עניין אינן תוואי.');
  return out;
 }
 function parseMapeak(raw,id){
  const obj=JSON.parse(raw);
  if(obj.id!==id||!Array.isArray(obj.dataContainer?.routes))throw Error('לא התקבלה רשומת Mapeak מתאימה.');
  const out=[];
  for(const route of obj.dataContainer.routes){
   if(!Array.isArray(route.segments))continue;
   const geometry=route.segments.filter(s=>Array.isArray(s.latlngs)&&s.latlngs.length).map(s=>s.latlngs.map(p=>coordinate(p.lat,p.lng)));
   if(geometry.reduce((n,g)=>n+g.length,0)<2)continue;
   out.push({name:route.name||'תוואי '+(out.length+1),start:geometry[0][0],geometry});
  }
  if(!out.length)throw Error('אין תוואי מפורט בקישור Mapeak.');
  return out;
 }
 function candidate(link){
  let u;try{u=new URL(link.url)}catch{return null}
  if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return null;
  const host=u.hostname.toLowerCase(),share=u.pathname.match(/^\/share\/([A-Za-z0-9_-]+)\/?$/),garmin=u.pathname.match(/\/(?:course)\/(\d+)\/?$/);
  const source=u.href;
  if(host==='israelhiking.osm.org.il'&&share)return {source,provider:'Israel Hiking',url:'https://israelhiking.osm.org.il/api/Urls/'+share[1]+'?format=gpx',format:'gpx'};
  if((host==='mapeak.com'||host==='www.mapeak.com')&&share)return {source,provider:'Mapeak',url:'https://mapeak.com/api/Urls/'+share[1],format:'mapeak',id:share[1]};
  if(host==='connect.garmin.com'&&garmin)return {source,provider:'Garmin',url:'https://connect.garmin.com/gc-api/course-service/course/gpx/'+garmin[1],format:'gpx'};
  if(host==='historicalrunning.github.io'&&u.protocol==='https:'&&/^\/HistoricalTools\/post-finder\/gpx\/[A-Za-z0-9_.\/-]+\.gpx$/i.test(u.pathname))return {source,provider:'GPX',url:source,format:'gpx'};
  return null;
 }
 async function fetchText(url,externalSignal){
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),10000);
  const onAbort=()=>abort.abort();externalSignal?.addEventListener('abort',onAbort,{once:true});
  try{
   if(externalSignal?.aborted)throw Error('הפעולה בוטלה.');
   const r=await fetch(url,{credentials:'omit',redirect:'error',signal:abort.signal,referrerPolicy:'no-referrer'});
   if(!r.ok)throw Error('HTTP '+r.status);
   if(Number(r.headers.get('Content-Length'))>MAX)throw Error('קובץ גדול מדי.');
   if(!r.body){const raw=await r.text();if(raw.length>MAX)throw Error('קובץ גדול מדי.');return raw}
   const rd=r.body.getReader(),decoder=new TextDecoder();let n=0,raw='';
   try{while(true){const {done,value}=await rd.read();if(done)break;n+=value.byteLength;if(n>MAX){await rd.cancel();throw Error('קובץ גדול מדי.')}raw+=decoder.decode(value,{stream:true});}return raw+decoder.decode()}finally{rd.releaseLock()}
  }finally{clearTimeout(timeout);externalSignal?.removeEventListener('abort',onAbort)}
 }
 async function read(c,signal){
  const raw=c.raw??await fetchText(c.url,signal);
  return (c.format==='mapeak'?parseMapeak(raw,c.id):parseGpx(raw)).map(t=>({...t,source:c.source,provider:c.provider,precision:c.format==='mapeak'?'route_start_geometry':'route_start_gpx'}));
 }
 return {candidate,parseGpx,parseMapeak,read};
})();
