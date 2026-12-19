import { QUICKCHECK_FUNNEL_EVENTS } from './quickcheckFunnelEvents';

/** Analytics for server-rendered public pages. Match CookieConsent: opt-in only.
 * Keep the calculator usable without JavaScript, and keep preview traffic out of GA4.
 */
export function staticAnalyticsScript(calculated?: boolean, entersQuickcheck = false): string {
  const isCalc = typeof calculated === 'boolean';
  return `(function(){
var id='G-CHJ99RY1Q1',key='ceo_ai_cookie_consent',host=location.hostname;
if(host!=='ceoaithailand.org'&&host!=='www.ceoaithailand.org')return;
var started=false,bar=document.getElementById('static-cookie-consent');
function consent(){try{return localStorage.getItem(key)||'';}catch(e){return 'necessary';}}
function safeLocation(value){
  try{var u=new URL(value);if((u.pathname==='/calc'||u.pathname==='/calc/')){
    ['price','cost','units','fixed'].forEach(function(k){u.searchParams.delete(k);});
  }return u.href;}catch(e){return '';}
}
function event(name){
  if(!started||consent()!=='all')return;
  try{var k='ceo_ai_'+name;if(sessionStorage.getItem(k))return;sessionStorage.setItem(k,'1');}catch(e){}
  window.gtag('event',name,{transport_type:'beacon'});
}
function start(){
  if(started||consent()!=='all')return;
  started=true;
  window.dataLayer=window.dataLayer||[];
  window.gtag=function(){window.dataLayer.push(arguments);};
  window.gtag('js',new Date());
  window.gtag('config',id,{page_location:safeLocation(location.href),page_referrer:safeLocation(document.referrer),linker:{domains:['b-tctraining.com','ceoaithailand.org']}});
  if(${isCalc || entersQuickcheck}) event('${QUICKCHECK_FUNNEL_EVENTS.landing_view}');
  if(${isCalc}){
    event('calc_landing_view');
    if(${calculated === true}){
      event('calc_calculated');
      event('${QUICKCHECK_FUNNEL_EVENTS.calculated}');
    }
    var cta=document.querySelector('a.cta');if(cta)cta.addEventListener('click',function(){event('calc_continue_click');});
  }
  var s=document.createElement('script');s.async=true;
  s.src='https://www.googletagmanager.com/gtag/js?id='+id;document.head.appendChild(s);
}
if(consent()==='all'){start();return;}
if(consent()==='necessary'||!bar)return;
bar.hidden=false;
function choose(value){
  try{localStorage.setItem(key,value);}catch(e){}
  bar.hidden=true;
  start();
}
document.getElementById('static-cookie-necessary').addEventListener('click',function(){choose('necessary');});
document.getElementById('static-cookie-all').addEventListener('click',function(){choose('all');});
})();`;
}

export function staticAnalyticsMarkup(calculated?: boolean, entersQuickcheck = false): string {
  return `<aside id="static-cookie-consent" hidden aria-label="ความยินยอมการใช้คุกกี้" style="position:sticky;bottom:0;z-index:10;padding:12px 16px;background:#020617;color:#f8fafc;border-top:1px solid #334155;text-align:center;font:14px Kanit,system-ui,sans-serif">
ใช้คุกกี้วิเคราะห์เมื่อคุณยินยอมเท่านั้น · <a href="/legal#cookies" style="color:#22d3ee">นโยบายคุกกี้</a>
<div style="display:flex;justify-content:center;gap:8px;max-width:460px;margin:8px auto 0">
<button type="button" id="static-cookie-necessary" style="flex:1;width:auto;margin:0;padding:10px;background:#0f172a;color:#f8fafc;border:1px solid #64748b;border-radius:8px;font:inherit">เฉพาะที่จำเป็น</button>
<button type="button" id="static-cookie-all" style="flex:1;width:auto;margin:0;padding:10px;background:#0f172a;color:#f8fafc;border:1px solid #64748b;border-radius:8px;font:inherit">ยอมรับทั้งหมด</button>
</div></aside><script>${staticAnalyticsScript(calculated, entersQuickcheck)}</script>`;
}
