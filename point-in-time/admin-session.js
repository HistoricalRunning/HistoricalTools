'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const repo = 'HistoricalRunning/HistoricalTools';
  let credential = '', active = false, busy = false;
  let tab = new URLSearchParams(location.search).get('tab') === 'routes' ? 'routes' : 'points';
  window.getAdminToken = () => active ? credential : '';
  const authStatus = text => { $('authStatus').textContent = text; };
  async function authenticated(path, key, options = {}) {
    if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid GitHub path');
    const r = await fetch('https://api.github.com' + path, {
      ...options, cache: 'no-store', credentials: 'omit',
      headers: {Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',
        ...(options.body ? {'Content-Type':'application/json'} : {}),
        Authorization:'Bearer ' + key},
    });
    if (!r.ok) {
      const msg = r.status===401 ? 'המפתח אינו תקף או שתוקפו פג.' :
        r.status===403 ? 'גישה נדחתה. בדקו את הרשאות המפתח ואת הגישה למאגר.' :
        r.status===409||r.status===422 ? 'הנתונים השתנו או שהבקשה נדחתה. יש לגבות ולטעון מחדש.' :
        r.status===404 ? 'המאגר או הנתון לא נמצא / אינו נגיש למפתח.' : 'GitHub החזיר שגיאה '+r.status+'.';
      const e=new Error(msg);e.status=r.status;throw e;
    }
    return r.status===204 ? null : r.json();
  }
  // The only authenticated transport available to the route editor. Never add this header to other origins.
  window.adminGitHub = (path,opts={}) => {
    if(!active||!credential) throw new Error('יש להתחבר מחדש.');
    return authenticated('/repos/'+repo+path,credential,opts);
  };
  function show() {
    $('adminTabs').hidden = !active;
    $('pointPanel').hidden = !active || tab!=='points';
    $('routePanel').hidden = !active || tab!=='routes';
    $('pointTab').setAttribute('aria-selected',String(tab==='points'));
    $('routeTab').setAttribute('aria-selected',String(tab==='routes'));
    if(active) {
      const u=new URL(location.href);if(tab==='routes')u.searchParams.set('tab','routes');else u.searchParams.delete('tab');history.replaceState(null,'',u);
      window.dispatchEvent(new CustomEvent('admin-tab',{detail:tab}));
    }
  }
  $('pointTab').onclick = () => {tab='points';show()};
  $('routeTab').onclick = () => {tab='routes';show()};
  async function unlock() {
    if(busy||active) return;
    const input=$('token');const key=input.value.trim();
    if(!key){authStatus('יש להזין מפתח GitHub מוגבל למאגר.');input.focus();return}
    if(!/^[A-Za-z0-9_]+$/.test(key)){authStatus('פורמט המפתח אינו תקין.');return}
    busy=true;$('unlock').disabled=true;authStatus('בודק גישה לחשבון ולמאגר…');
    try {
      const [user,metadata] = await Promise.all([authenticated('/user',key),authenticated('/repos/'+repo,key)]);
      if(!user?.login||metadata.full_name?.toLowerCase()!==repo.toLowerCase())throw new Error('לא ניתן לאמת את החשבון והמאגר.');
      if(metadata.permissions?.push===false)throw new Error('לחשבון אין הרשאת כתיבה למאגר.');
      credential=key;active=true;input.value='';$('loginFields').hidden=true;$('authConnected').hidden=false;$('authConnected').textContent='מחובר ל־GitHub: '+user.login;
      $('forget').hidden=false;authStatus('הגישה למאגר אומתה. GitHub יאמת מחדש הרשאת Contents: Write בעת הפרסום.');show();
    }catch(e){credential='';active=false;input.value='';authStatus(e.message);show();input.focus()}
    finally{busy=false;$('unlock').disabled=false}
  }
  $('unlock').onclick=unlock;
  $('token').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();unlock()}});
  $('forget').onclick=()=>{credential='';active=false;$('token').value='';$('loginFields').hidden=false;$('authConnected').hidden=true;$('forget').hidden=true;authStatus('הממשק ננעל. המפתח נמחק מהזיכרון.');show();window.dispatchEvent(new Event('admin-locked'))};
  show();
})();
