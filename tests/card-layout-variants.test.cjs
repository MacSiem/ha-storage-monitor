// DB1 card sizes: button / tile / compact from the shared layout module, the
// full card in the shared dialog, the household (non-administrator) view from
// entities, the ha-form editor and the 5.3 full card for YAML without variant.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {assertOnlyUnusedCssRemoved,splitStyles,selectorMatches}=require('./helpers/css-diff.cjs');
const ROOT=path.join(__dirname,'..');
const SOURCE=readFileSync(path.join(ROOT,'ha-storage-monitor.js'),'utf8');

const ENTITIES={
 'sensor.storage_monitor_config_used_percent':{entity_id:'sensor.storage_monitor_config_used_percent',platform:'ha_storage_monitor',translation_key:'used_percent'},
 'sensor.storage_monitor_media_used_percent':{entity_id:'sensor.storage_monitor_media_used_percent',platform:'ha_storage_monitor',translation_key:'used_percent'},
 'sensor.storage_monitor_last_backup':{entity_id:'sensor.storage_monitor_last_backup',platform:'ha_storage_monitor',translation_key:'last_backup'},
 'binary_sensor.storage_monitor_problem':{entity_id:'binary_sensor.storage_monitor_problem',platform:'ha_storage_monitor',translation_key:'problem'},
};
const recent=new Date(Date.now()-2*3600000).toISOString();
function entityStates({config='72.4',media='41',backup=recent,failed=false,problem='off',reasons=[]}={}){
 return {
  'sensor.storage_monitor_config_used_percent':{state:String(config),attributes:{unit_of_measurement:'%'}},
  'sensor.storage_monitor_media_used_percent':{state:String(media),attributes:{unit_of_measurement:'%'}},
  'sensor.storage_monitor_last_backup':{state:backup,attributes:{device_class:'timestamp',last_attempted:backup,last_attempt_failed:failed}},
  'binary_sensor.storage_monitor_problem':{state:problem,attributes:{reasons}},
 };
}
function setup({admin=true,language='en',states=entityStates(),entities=ENTITIES,host={disk_total:100,disk_used:72,disk_free:28}}={}){
 const dom=new JSDOM('',{runScripts:'dangerously',pretendToBeVisual:true,url:'http://localhost/lovelace/dyski'});
 dom.window.console.debug=()=>{};dom.window.console.warn=()=>{};dom.window.console.info=()=>{};
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
 dom.window.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
 dom.window.eval(SOURCE);
 const calls=[];
 const hass={language,locale:{language,time_format:'24'},config:{time_zone:'UTC'},user:{id:admin?'qa-admin':'qa-member',is_admin:admin},
  connection:{connected:true},themes:{darkMode:false},states,entities,
  callWS:async m=>{calls.push(m.endpoint||m.type);return {'/host/info':host,'/os/info':{version:'QA'},'/addons':{addons:[]},'/backups':{backups:[]},'config_entries/get':[]}[m.endpoint||m.type]||{};}};
 const card=dom.window.document.createElement('ha-storage-monitor');
 const settle=async()=>{for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r));card._doUpdateContent();};
 const mount=async config=>{card.setConfig(config);dom.window.document.body.append(card);card.hass=hass;await settle();return card;};
 return {dom,card,hass,calls,mount,settle,root:()=>card.shadowRoot};
}
const surface=f=>f.root().querySelector('.hat-l');

test('grid and card size come from the shared layout for every size',()=>{
 const f=setup();try{
  const expect={button:[{columns:6,rows:1,min_columns:3,min_rows:1,max_rows:1},1],tile:[{columns:6,rows:1,min_columns:3,min_rows:1,max_rows:2},1],
   compact:[{columns:12,rows:'auto',min_rows:2,min_columns:6},3],full:[{columns:12,min_columns:6},6]};
  for(const [variant,[grid,size]] of Object.entries(expect)){
   f.card.setConfig({variant});
   assert.deepEqual(JSON.parse(JSON.stringify(f.card.getGridOptions())),grid,variant);assert.equal(f.card.getCardSize(),size,variant);
  }
  f.card.setConfig({});assert.deepEqual(JSON.parse(JSON.stringify(f.card.getGridOptions())),{columns:12,min_columns:6});assert.equal(f.card.getCardSize(),6);
  assert.throws(()=>f.card.setConfig({variant:'button',appearance:'round'}),/appearance/);
  f.card.setConfig({variant:'future'});assert.equal(f.card._variant(),'full','An unknown 5.3 variant keeps the full card');
 }finally{f.dom.window.close();}
});

test('administrator button reads "Disk 72% · Backups OK, last HH:MM" with a refresh quick action',async()=>{
 const f=setup();try{
  await f.mount({variant:'button',appearance:'pill'});
  const l=surface(f);assert.equal(l.dataset.variant,'button');assert.equal(l.dataset.appearance,'pill');assert.equal(l.dataset.state,'ok');
  assert.equal(l.querySelector('.hat-l-name').textContent,'Disk');
  assert.equal(l.querySelector('.hat-l-value').textContent,'72%','The card uses its own Supervisor reading');
  assert.match(l.querySelector('.hat-l-secondary').textContent,/^Backups OK, last \d{2}:\d{2}$/);
  const refresh=l.querySelector('[data-hat-action=refresh]');assert.ok(refresh);assert.equal(refresh.getAttribute('aria-label'),'Refresh now');
  const before=f.calls.length;refresh.click();await f.settle();assert.ok(f.calls.length>before,'Refresh reads the source again');
  assert.equal(f.card._fullView,undefined,'A quick action does not open the dialog');
 }finally{f.dom.window.close();}
});

for(const [name,host,states,expected] of [
 ['80 % is a warning',{disk_total:100,disk_used:80,disk_free:20},entityStates(),'warn'],
 ['90 % is an error',{disk_total:100,disk_used:90,disk_free:10},entityStates(),'error'],
 ['a failed automatic backup is an error',{disk_total:100,disk_used:40,disk_free:60},entityStates({failed:true,problem:'on',reasons:['backup_failed']}),'error'],
])test(`summary state: ${name}`,async()=>{
 const f=setup({host,states});try{
  await f.mount({variant:'tile'});assert.equal(surface(f).dataset.state,expected);
  if(expected==='error'&&name.includes('backup'))assert.match(surface(f).textContent,/Last backup failed/);
 }finally{f.dom.window.close();}
});

test('household tile is read from entities without administrator WebSocket calls and taps open entity details',async()=>{
 const f=setup({admin:false,language:'pl'});try{
  await f.mount({variant:'tile',title:'Serwer'});
  assert.deepEqual(f.calls,[],'No WebSocket call for a household member');
  const l=surface(f);
  assert.equal(l.querySelector('.hat-l-name').textContent,'Serwer');
  assert.equal(l.querySelector('.hat-l-value').textContent,'72,4%','The fullest filesystem');
  assert.match(l.textContent,/Kopie OK, ostatnia \d{2}:\d{2}/);
  assert.equal(l.querySelectorAll('[data-hat-action]').length,0,'Household members get no actions');
  let detail=null;f.card.addEventListener('hass-more-info',event=>{detail=event.detail;});
  f.root().getElementById('storage-open-full').click();
  assert.deepEqual({...detail},{entityId:'sensor.storage_monitor_config_used_percent'});
  assert.equal(f.card._fullView,undefined);
  f.hass.states={...f.hass.states,'sensor.storage_monitor_config_used_percent':{state:'93',attributes:{}}};f.card.hass={...f.hass};
  assert.equal(surface(f).dataset.state,'error','Every entity update refreshes the summary');assert.deepEqual(f.calls,[]);
 }finally{f.dom.window.close();}
});

test('household member without the integration reads that it is not set up',async()=>{
 const f=setup({admin:false,states:{},entities:{}});try{
  await f.mount({variant:'button'});
  assert.match(surface(f).textContent,/No data.*Integration not set up/);
  assert.equal(surface(f).dataset.state,'idle');assert.deepEqual(f.calls,['config_entries/get']);
 }finally{f.dom.window.close();}
});

test('before its first read an administrator tile shows the last known entity values, never "No data"',async()=>{
 const f=setup();let release;try{
  f.hass.callWS=()=>new Promise(r=>{release=r;});
  f.card.setConfig({variant:'tile'});f.dom.window.document.body.append(f.card);f.card.hass=f.hass;
  assert.equal(f.card._loading,true);
  assert.equal(surface(f).querySelector('.hat-l-value').textContent,'72.4%');assert.doesNotMatch(surface(f).textContent,/No data|No measurement/);
  const g=setup({states:{},entities:{}});try{
   g.hass.callWS=()=>new Promise(()=>{});g.card.setConfig({variant:'tile'});g.dom.window.document.body.append(g.card);g.card.hass=g.hass;
   assert.match(g.card.shadowRoot.querySelector('.hat-l').textContent,/Waiting for data/);
   assert.doesNotMatch(g.card.shadowRoot.querySelector('.hat-l').textContent,/No data/);
  }finally{g.dom.window.close();}
 }finally{release?.({});f.dom.window.close();}
});

test('name, title and values are escaped (XSS)',async()=>{
 const f=setup({admin:false,states:{...entityStates(),'sensor.storage_monitor_config_used_percent':{state:'<img src=x onerror=alert(1)>',attributes:{}}}});try{
  await f.mount({variant:'compact',name:'<img src=x onerror=alert(2)>',title:'<script>alert(3)</script>'});
  assert.equal(f.root().querySelectorAll('img,script').length,0);
  assert.equal(surface(f).querySelector('.hat-l-name').textContent,'<img src=x onerror=alert(2)>');
  assert.equal(surface(f).querySelector('.hat-l-value').textContent,'41%','A non-numeric state is ignored');
  f.card.setConfig({variant:'tile',title:'<script>alert(3)</script>'});f.card.hass={...f.hass};
  assert.equal(surface(f).querySelector('.hat-l-name').textContent,'<script>alert(3)</script>');assert.equal(f.root().querySelectorAll('script').length,0);
 }finally{f.dom.window.close();}
});

test('tap opens the full card in the shared dialog with the owner\'s data and full-card options only',async()=>{
 const f=setup();try{
  await f.mount({variant:'button',appearance:'pill',name:'Disk',title:'Home server',default_tab:'backups',tabs:['overview','backups'],show_help:false});
  const reads=f.calls.length;
  f.root().getElementById('storage-open-full').click();
  const view=f.card._fullView;assert.equal(view.localName,'ha-tools-full-card-dialog-v1');
  assert.equal(view.shadowRoot.querySelector('#t').textContent,'Disk');
  const full=view._card;assert.equal(full._variant(),'full');
  assert.deepEqual({...full._raw},{title:'Home server',default_tab:'backups',tabs:['overview','backups'],show_help:false,variant:'full',show_support:false,show_title:false});
  assert.match(full.shadowRoot.innerHTML,/\.card-header h2\{display:none\}/,'The dialog header carries the title once');
  assert.equal(full._storageData,f.card._storageData);assert.equal(f.calls.length,reads,'The dialog reuses the owner measurement');
  assert.deepEqual([...full.shadowRoot.querySelectorAll('.tab-button')].map(b=>b.dataset.tab),['overview','backups']);
  assert.equal(full._activeTab,'backups');assert.match(full.shadowRoot.innerHTML,/\.storage-help\{display:none!important\}/);
  f.root().getElementById('storage-open-full').click();assert.equal(f.card._fullView,view,'A second tap does not stack dialogs');
  view.shadowRoot.querySelector('[data-close]').click();
  assert.equal(view.isConnected,false);assert.equal(f.card._fullView,null);assert.equal(full._hass,null);
 }finally{f.dom.window.close();}
});

// 229ebcc is the 5.3.0 release source (origin/main before 5.4.0). A shallow
// checkout without it skips this comparison instead of failing.
const TAB_BAR_546=[
 ['.tabs {flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;scrollbar-width:thin;padding:0 8px!important;',
  '.tabs {flex-wrap:wrap!important;overflow:visible!important;padding:0 8px!important;'],
 [':host .tabs button {flex:0 0 auto!important;white-space:nowrap!important;overflow-wrap:normal;',
  ':host .tabs button {flex:0 1 auto!important;max-width:100%;white-space:normal!important;overflow-wrap:normal;'],
];
// 5.4.7: readable text colours, see contrast_547.test.cjs. New colour tokens are
// taken out; each changed rule must be present once before it is compared.
const CONTRAST_TOKENS_547=/\n {2,4}(?:\/\* Text needs 4\.5:1 [^\n]*|--(?:primary|success|warning|error|note)-text: [^\n]*;)(?=\n)/g;
const CONTRAST_547=[
 // Not a colour: under a centred gauge the labels of the rows start at one line; the reason of a missing system name is a row too.
 ['.gi-row span:first-child { min-width: 50px; }','.gi-row span:first-child { min-width: 50px; text-align: start; }\n.gi-why { padding-top: 6px; text-align: start; }'],
 [':host .tabs button[aria-selected=true] {color:var(--primary-color,var(--_hat-primary))!important;border-bottom:3px solid currentColor!important;}',
  ':host .tabs button[aria-selected=true] {color:var(--primary-text)!important;border-bottom:3px solid var(--primary-color,var(--_hat-primary))!important;}'],
 ['border-color: var(--bento-primary); color: var(--bento-primary); }','border-color: var(--bento-primary); color: var(--primary-text); }'],
 ['table th:hover { background: rgba(59, 130, 246, 0.06); color: var(--bento-primary); }','table th:hover { background: rgba(59, 130, 246, 0.06); color: var(--primary-text); }'],
 ['.suggestion-savings { font-size: 12px; color: var(--bento-primary);','.suggestion-savings { font-size: 12px; color: var(--primary-text);'],
 ['{content:attr(data-label) ": ";font-size:12px;color:var(--secondary-text-color,var(--_hat-text-2));}','{content:attr(data-label) ": ";font-size:12px;color:var(--note-text);}'],
 // A long disk name in the picker no longer makes this area wider than the card.
 ['[data-storage-native-surface] {display:grid;gap:8px;','[data-storage-native-surface] {display:grid;grid-template-columns:minmax(0,1fr);gap:8px;'],
];
// 5.4.7: a readable measured history with many samples, see history_chart.test.cjs.
const CHART_547=[
 ['.trend-mark[aria-pressed="true"],.trend-mark:focus-visible { z-index:2; background:var(--card-background-color,#fff); }',
  String.raw`.trend-plot-complete { margin-bottom:40px; }
/* A small ring for the selected measurement; the 44 px around it stays the touch target. */
.trend-mark[aria-pressed="true"],.trend-mark:focus-visible { z-index:2; }
.storage-history .trend-mark[aria-pressed="true"] { outline:0; }
.trend-mark[aria-pressed="true"]::after { content:""; position:absolute; left:13px; top:13px; width:18px; height:18px; box-sizing:border-box; border:2px solid var(--primary-color,#4263b3); border-radius:50%; }
.storage-history .trend-mark:focus-visible { outline:2px solid var(--primary-color,#4263b3); outline-offset:-10px; }`],
 ['.trend-step-total {stroke:var(--primary-text-color,var(--_hat-text));stroke-width:2;stroke-dasharray:5 3;}',
  '.trend-step-total {stroke:var(--secondary-text-color,var(--_hat-text-2));stroke-width:1;}'],
 // Declarations that the later, more specific `:host .trend-data button` already overrode.
 ['.trend-data button { width:100%; display:grid; grid-template-columns:1fr 1fr; gap:8px; text-align:start;',
  '.trend-data button { width:100%; text-align:start;'],
];
let OLD=null;try{OLD=execFileSync('git',['show','229ebcc:ha-storage-monitor.js'],{cwd:ROOT,encoding:'utf8',stdio:['ignore','pipe','ignore']});}catch(_){}
test('YAML without variant renders the 5.3 full card byte for byte',{skip:OLD?false:'5.3.0 source not in this checkout'},async()=>{
 const old=OLD;
 const render=async source=>{
  const dom=new JSDOM('',{runScripts:'dangerously',pretendToBeVisual:true,url:'http://localhost/'});
  dom.window.console.info=()=>{};dom.window.console.warn=()=>{};dom.window.console.debug=()=>{};dom.window.eval(source);
  const card=dom.window.document.createElement('ha-storage-monitor');card.setConfig({title:'QA',default_tab:'overview'});dom.window.document.body.append(card);
  card.hass={language:'en',user:{id:'qa',is_admin:true},states:{},themes:{darkMode:false},connection:{connected:true},
   callWS:async m=>({'/host/info':{disk_total:100,disk_used:40,disk_free:60,hostname:'qa'},'/os/info':{version:'QA'},'/addons':{addons:[]},'/backups':{backups:[]},'config_entries/get':[]}[m.endpoint||m.type]||{})};
  for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r));
  const result={shell:card._lastHtml,grid:JSON.stringify(card.getGridOptions()),size:card.getCardSize()};dom.window.close();return result;
 };
 const [before,after]=await Promise.all([render(old),render(SOURCE)]);
 assert.ok(before.shell.length>1000);
 // 5.4.6: the one deliberate change to this stylesheet. The tab bar wraps to a
 // second row instead of scrolling sideways, so every tab is fully visible.
 // Every other rule is still compared as before.
 for(const [was,now] of TAB_BAR_546){
  assert.equal(before.shell.split(was).length,2,'5.3 tab bar rule present once');
  assert.equal(after.shell.split(now).length,2,'5.4.6 tab bar rule present once');
  before.shell=before.shell.replace(was,now);
 }
 assert.equal((after.shell.match(CONTRAST_TOKENS_547)||[]).length,10,'one light and one dark set of text colours');
 after.shell=after.shell.replace(CONTRAST_TOKENS_547,'');
 for(const [was,now] of [...CONTRAST_547,...CHART_547]){
  assert.equal(before.shell.split(was).length,2,`5.3 rule present once: ${was}`);
  assert.equal(after.shell.split(now).length,2,`5.4.7 rule present once: ${now}`);
  before.shell=before.shell.replace(was,now);
 }
 // 5.4.7: the tab says "Add-ons", as Home Assistant does.
 const was='aria-label="Addons and Integrations">Addons & Integrations<',now='aria-label="Add-ons and integrations">Add-ons & integrations<';
 assert.equal(before.shell.split(was).length,2);assert.equal(after.shell.split(now).length,2);before.shell=before.shell.replace(was,now);
 // 5.4.6 (V8): the markup stays byte for byte. The stylesheet may only lose
 // rules whose selectors match no element the card renders (dead CSS of the
 // shared design system); no rule is added or changed.
 const {removedBytes}=assertOnlyUnusedCssRemoved(before.shell,after.shell,'5.3 full card');
 assert.ok(removedBytes>0,'the dead shared CSS is gone');
 assert.equal(after.grid,before.grid);assert.equal(after.size,before.size);
});

test('the CSS check fails when a rule used by the 5.3 full card is removed',{skip:OLD?false:'5.3.0 source not in this checkout'},async()=>{
 const dom=new JSDOM('',{runScripts:'dangerously',pretendToBeVisual:true,url:'http://localhost/'});
 dom.window.console.info=()=>{};dom.window.console.warn=()=>{};dom.window.console.debug=()=>{};dom.window.eval(OLD);
 const card=dom.window.document.createElement('ha-storage-monitor');card.setConfig({title:'QA',default_tab:'overview'});dom.window.document.body.append(card);
 card.hass={language:'en',user:{id:'qa',is_admin:true},states:{},themes:{darkMode:false},connection:{connected:true},
  callWS:async m=>({'/host/info':{disk_total:100,disk_used:40,disk_free:60,hostname:'qa'},'/os/info':{version:'QA'},'/addons':{addons:[]},'/backups':{backups:[]},'config_entries/get':[]}[m.endpoint||m.type]||{})};
 for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r));
 const shell=card._lastHtml;dom.window.close();
 // The markup parses to the whole card: a placeholder must not hide elements.
 const page=new JSDOM('<!doctype html><body>'+splitStyles(shell).markup+'</body>');
 assert.ok(selectorMatches(page.window.document,'.card-header'),'the header is visible to the check');
 assert.ok(selectorMatches(page.window.document,'.tab-button'),'the tabs are visible to the check');
 page.window.close();
 // Removing a used rule or one used selector of a list must fail.
 const check=new JSDOM('<!doctype html><body>'+splitStyles(shell).markup+'</body>');
 const raw=[...splitStyles(shell).css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>!/\/\*|@/.test(m[1]));
 const used=part=>selectorMatches(check.window.document,part);
 const single=raw.find(m=>!m[1].includes(',')&&/^\.[\w-]+$/.test(m[1].trim())&&used(m[1].trim()));
 const list=raw.find(m=>{const parts=m[1].split(',').map(p=>p.trim());return parts.length>1&&parts.some(used)&&!parts.every(used);});
 check.window.close();
 assert.ok(single&&list);
 assert.throws(()=>assertOnlyUnusedCssRemoved(shell,shell.replace(single[0],single[0].match(/^\s*/)[0]),'negative'),
   new RegExp('removed rule is used: '+single[1].trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 const parts=list[1].split(',').map(p=>p.trim()),dropped=parts.find(p=>selectorMatches(new JSDOM('<!doctype html><body>'+splitStyles(shell).markup+'</body>').window.document,p));
 const lead=list[1].match(/^\s*/)[0];
 assert.throws(()=>assertOnlyUnusedCssRemoved(shell,shell.replace(list[0],lead+parts.filter(p=>p!==dropped).join(', ')+' {'+list[2]+'}'),'negative'),
   /removed selector is used/);
 assert.equal(assertOnlyUnusedCssRemoved(shell,shell,'same').removedBytes,0);
});

test('editor keeps YAML minimal and clearing the size restores the full card',()=>{
 const f=setup();try{
  const e=f.dom.window.document.createElement('ha-storage-monitor-editor');e.hass=f.hass;f.dom.window.document.body.append(e);
  e.setConfig({type:'custom:ha-storage-monitor',measured_history:{scope:'disk'}});
  const form=e.shadowRoot.querySelector('#smon-layout-form ha-form');assert.ok(form);
  assert.deepEqual([...form.schema.map(item=>item.name)],['variant','content_group','appearance_group','interactions_group']);
  assert.equal(form.data.appearance,'card');assert.deepEqual([...form.data.tabs],['overview','addons','backups','files','trend']);
  let emitted;e.addEventListener('config-changed',event=>{emitted=event.detail.config;});
  form.dispatchEvent(new f.dom.window.CustomEvent('value-changed',{detail:{value:{...form.data,variant:'button',appearance:'pill'}}}));
  assert.deepEqual(JSON.parse(JSON.stringify(emitted)),{type:'custom:ha-storage-monitor',measured_history:{scope:'disk'},variant:'button',appearance:'pill'});
  form.dispatchEvent(new f.dom.window.CustomEvent('value-changed',{detail:{value:{...form.data,variant:undefined,appearance:'card'}}}));
  assert.deepEqual(JSON.parse(JSON.stringify(emitted)),{type:'custom:ha-storage-monitor',measured_history:{scope:'disk'}});
  assert.ok(e.shadowRoot.getElementById('cf_data_source'),'Source settings stay below the form');
  assert.equal(e.shadowRoot.getElementById('cf_variant'),null);
 }finally{f.dom.window.close();}
});

test('a second copy of the bundle does not throw and registers the card once',()=>{
 const f=setup();try{
  f.dom.window.eval(SOURCE);
  assert.equal(f.dom.window.customCards.filter(c=>c.type==='ha-storage-monitor').length,1);
  assert.ok(f.dom.window.customElements.get('ha-storage-monitor-editor'));
 }finally{f.dom.window.close();}
});

// Card layout 1.0.1: show_title hides only the h2; the older show_header keeps
// doing the same for YAML written before 5.4.1; without either the title stays.
for (const [label,extra,hidden] of [['show_title: false',{show_title:false},true],['show_header: false',{show_header:false},true],['no title option',{},false],['show_title: true',{show_title:true},false]]) {
 test(`full card with ${label} ${hidden?'hides only the title':'keeps the title'}; Refresh and cleanup review stay`,async()=>{
  const f=setup();try{
   await f.mount({variant:'full',title:'Home server',...extra});
   const root=f.root(),css=[...root.querySelectorAll('style')].map(s=>s.textContent).join('\n');
   assert.equal(/\.card-header h2\{display:none\}/.test(css),hidden);
   assert.equal(root.querySelector('.card-header h2').textContent.includes('Home server'),true,'The title stays in the DOM for assistive context');
   assert.ok(root.getElementById('refreshBtn'),'Refresh stays');assert.ok(root.getElementById('cleanupBtn'),'Cleanup review stays');
   assert.ok(root.querySelector('.tab-button'),'Tabs stay');
  }finally{f.dom.window.close();}
 });
}

test('the "Dyski" button opens a dialog titled "Dyski", shown once',async()=>{
 const f=setup({language:'pl'});try{
  await f.mount({variant:'button',name:'Dyski'});
  assert.match(f.root().getElementById('storage-open-full').getAttribute('aria-label'),/^Dyski\. /,'The spoken label starts with the visible name');
  f.root().getElementById('storage-open-full').click();
  const view=f.card._fullView;
  assert.equal(view.shadowRoot.querySelector('#t').textContent,'Dyski');
  assert.match(view._card.shadowRoot.innerHTML,/\.card-header h2\{display:none\}/,'The card title inside the dialog is hidden');
  view.shadowRoot.querySelector('[data-close]').click();
  await f.mount({variant:'button'});
  f.root().getElementById('storage-open-full').click();
  assert.equal(f.card._fullView.shadowRoot.querySelector('#t').textContent,surface(f).querySelector('.hat-l-name').textContent,'Without a name or title the dialog repeats the name the button shows');
  assert.equal(f.card._fullView.shadowRoot.querySelector('#t').textContent,'Dysk');
 }finally{f.dom.window.close();}
});

test('a backup finished on an HA clock up to 5 min ahead still reads "Backups OK", not an old date',async()=>{
 const f=setup({states:entityStates({backup:new Date(Date.now()+120000).toISOString()})});try{
  await f.mount({variant:'tile'});
  assert.match(surface(f).querySelector('.hat-l-secondary').textContent,/^Backups OK, last /);
 }finally{f.dom.window.close();}
});
