const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
function fixture(overrides={}) {
 const dom=new JSDOM('',{runScripts:'dangerously',pretendToBeVisual:true,url:'http://localhost/'});
 dom.window.eval(readFileSync(require('node:path').join(__dirname,'../ha-storage-monitor.js'),'utf8'));
 const card=dom.window.document.createElement('ha-storage-monitor');card.setConfig({title:'QA'});
 card._hass={language:'en',user:{is_admin:true,id:'qa'},callWS:async m=>{
  if(Object.hasOwn(overrides,m.endpoint||m.type)){const v=overrides[m.endpoint||m.type];if(v instanceof Error)throw v;return v;}
  return {'/host/info':{disk_total:100,disk_used:40,disk_free:50},'/os/info':{version:'QA'},'/addons':{addons:[]},'/backups':{backups:[]},'config_entries/get':[]}[m.endpoint||m.type]||{};
 }};card._updateContent=()=>{};card._render();return {dom,card};
}
test('configuration edit retains loaded data and selected tab',async()=>{
 const {dom,card}=fixture();try{await card._loadStorageData();card._doUpdateContent();card.setConfig({title:'Changed'});assert.match(card.shadowRoot.querySelector('#content').textContent,/100.0 GiB/);}finally{dom.window.close();}
});
test('unavailable inventories are never presented as empty',async()=>{
 const {dom,card}=fixture({'/addons':new Error('offline'),'/backups':new Error('offline')});try{await card._loadStorageData();assert.match(card._renderAddonsAndIntegrations(card._storageData),/The Supervisor did not return the add-on list\./);assert.doesNotMatch(card._renderAddonsAndIntegrations(card._storageData),/Add-ons \(0\)|\(N\/A\)/);assert.match(card._renderBackups(card._storageData),/The Supervisor did not return the backup list\. <button type="button" data-smon-retry>/);assert.doesNotMatch(card._renderBackups(card._storageData),/No backups found/);}finally{dom.window.close();}
});
test('backup measurements never claim to measure local directories',async()=>{
 const {dom,card}=fixture({'/backups':{backups:[{name:'Remote',slug:'qa',size_bytes:10485760,locations:['network']} ]}});try{await card._loadStorageData();const doc=new JSDOM(card._renderFiles(card._storageData));for(const path of ['/backup/','/addons/']){const row=[...doc.window.document.querySelectorAll('tr')].find(r=>r.textContent.includes(path));assert.match(row.cells[1].textContent,/N\/A/);}doc.window.close();}finally{dom.window.close();}
});
test('Supervisor connection failure explains retry, not installation',async()=>{
 const {dom,card}=fixture({'/host/info':new Error('connection failed')});try{await card._loadStorageData();card._doUpdateContent();assert.doesNotMatch(card.shadowRoot.textContent,/Install HA OS/);assert.match(card.shadowRoot.textContent,/unavailable|retry/i);}finally{dom.window.close();}
});
test('invalid host measurements remain unavailable without NaN or invented free space',async()=>{
 const {dom,card}=fixture({'/host/info':{disk_total:'100',disk_used:-1}});try{await card._loadStorageData();assert.equal(card._storageData.diskTotal,null);assert.equal(card._storageData.diskUsed,null);assert.equal(card._storageData.diskFree,null);card._doUpdateContent();assert.doesNotMatch(card.shadowRoot.textContent,/NaN/);}finally{dom.window.close();}
});
test('Polish tabs, refresh, overview and backup headers use HA language',async()=>{
 const {dom,card}=fixture({'/backups':{backups:[{name:'Authored Backup',size_bytes:0,date:'2026-10-06',type:'full'}]}});try{await card._loadStorageData();card._lang='pl';card._render();card._doUpdateContent();assert.match(card.shadowRoot.textContent,/Przegląd/);assert.match(card.shadowRoot.textContent,/Odśwież/);assert.match(card._renderBackups(card._storageData),/Data/);assert.match(card._renderBackups(card._storageData),/Authored Backup/);assert.doesNotMatch(card._renderCleanup(card._storageData),/Supervisor reports|Disk capacity/);}finally{dom.window.close();}
});
test('detaching a card invalidates pending administrator work',async()=>{
 const {dom,card}=fixture();let resolveHost,calls=0;
 card._hass.callWS=async()=>{calls++;return calls===1 ? new Promise(r=>resolveHost=r) : {};};
 try{dom.window.document.body.append(card);const pending=card._loadStorageData();card.remove();resolveHost({disk_total:100,disk_used:40,disk_free:50});await pending;assert.equal(calls,1);assert.equal(card._storageData,null);}finally{dom.window.close();}
});
test('missing config entry source stays unavailable and successful read is dated',async()=>{
 const {dom,card}=fixture({'config_entries/get':[{title:'QA entry',domain:'qa_demo'}]});
 try{await card._loadStorageData();const doc=new JSDOM(card._renderAddonsAndIntegrations(card._storageData));const row=[...doc.window.document.querySelectorAll('tr')].find(r=>r.textContent.includes('QA entry'));assert.equal(row.cells[2].textContent,'N/A');doc.window.close();card._doUpdateContent();assert.match(card.shadowRoot.querySelector('#content').textContent,/Last successful read:/);}finally{dom.window.close();}
});
test('ordinary HA updates retain editor input focus and selection',()=>{
 const {dom}=fixture();try{const editor=dom.window.document.createElement('ha-storage-monitor-editor');dom.window.document.body.append(editor);editor.setConfig({title:'QA title',measured_history:{scope:'QA scope'}});const admin={language:'en',user:{id:'qa',is_admin:true},states:{}};editor.hass=admin;const input=editor.shadowRoot.getElementById('cf_scope');input.focus();input.setSelectionRange(2,4);editor.hass={...admin};assert.equal(editor.shadowRoot.getElementById('cf_scope'),input);assert.equal(editor.shadowRoot.activeElement,input);assert.equal(input.selectionStart,2);assert.equal(input.selectionEnd,4);}finally{dom.window.close();}
});
test('installed add-ons with unknown state stay visible and counted',async()=>{
 const {dom,card}=fixture({'/addons':{addons:[{slug:'qa_unknown',name:'QA unknown-state add-on',state:'unknown'}]}});
 try{await card._loadStorageData();assert.equal(card._storageData.addonCount,1);assert.match(card._renderAddonsAndIntegrations(card._storageData),/QA unknown-state add-on/);assert.equal(card._storageData.addons[0].measured,false);}finally{dom.window.close();}
});

for(const language of ['en','pl']) {
 for(const [name,overrides,code] of [
  ['complete supported sources',{},'success'],
  ['missing free measurement',{'/host/info':{disk_total:100,disk_used:40}},'partial'],
  ['negative free measurement',{'/host/info':{disk_total:100,disk_used:40,disk_free:-1}},'partial'],
  ['string free measurement',{'/host/info':{disk_total:100,disk_used:40,disk_free:'60'}},'partial'],
  ['free exceeds total',{'/host/info':{disk_total:100,disk_used:40,disk_free:101}},'partial'],
  ['missing backup source',{'/backups':new Error('QA_RAW_BACKUPS')},'partial'],
  ['missing integration inventory',{'config_entries/get':null},'partial'],
  ['malformed addon entries',{'/addons':{addons:[null]}},'partial'],
  ['malformed backup entries',{'/backups':{backups:[null]}},'partial'],
  ['malformed config entries',{'config_entries/get':[null]},'partial'],
  ['no supported data',{'/host/info':{}},'no_data'],
  ['host transport error',{'/host/info':new Error('QA_RAW_HOST')},'error']
 ])test(`main refresh ${name} has truthful ${language} result`,async()=>{
  const {dom,card}=fixture(overrides);try{
   card._lang=language;await card._loadStorageData();card._doUpdateContent();
   const badge=card.shadowRoot.querySelector('[data-storage-result] [data-result-state]');assert.ok(badge);assert.equal(badge.dataset.resultState,code);
   const labels={en:{success:'Success',partial:'Partial',no_data:'No data',error:'Error'},pl:{success:'Sukces',partial:'Częściowo',no_data:'Brak danych',error:'Błąd'}};
   assert.match(badge.textContent,new RegExp(labels[language][code]));assert.doesNotMatch(card.shadowRoot.textContent,/QA_RAW_|TypeError|Cannot read/);
   if(code==='success'){assert.equal(card._storageData.categories.find(c=>c.name==='Database (Recorder)').measured,false);}
   if(name==='malformed addon entries'){assert.equal(card._storageData.addons.length,0);assert.equal(card._storageData.categories.find(c=>c.name==='Add-ons').measured,false);}
   if(name==='malformed backup entries'){assert.equal(card._storageData.backups.length,0);assert.equal(card._storageData.categories.find(c=>c.name==='Backups').measured,false);}
  }finally{dom.window.close();}
 });
 test(`main refresh pending clears previous success in ${language}`,async()=>{
  const {dom,card}=fixture();let release;try{
   card._lang=language;await card._loadStorageData();card._doUpdateContent();
   card._hass.callWS=async m=>m.endpoint==='/host/info'?new Promise(r=>release=r):{};
   const pending=card._loadStorageData();card._doUpdateContent();
   const badge=card.shadowRoot.querySelector('[data-storage-result] [data-result-state]');
   // Release before asserting so even a RED assertion cannot leave an unresolved test.
   release({});await pending;
   assert.ok(badge);assert.equal(badge.dataset.resultState,'not_checked');assert.equal(badge.textContent.includes(language==='pl'?'Nie sprawdzono':'Not checked'),true);
  }finally{release?.({});dom.window.close();}
 });
 test(`unexpected projection exception is localized and hides raw markers in ${language}`,async()=>{
  const badAddon={slug:'qa',name:'QA'};Object.defineProperty(badAddon,'disk_usage',{get(){throw new Error('QA_RAW_PROJECTION');}});
  const {dom,card}=fixture({'/addons':{addons:[badAddon]}});try{
   card._lang=language;await card._loadStorageData();card._doUpdateContent();
   assert.equal(card.shadowRoot.querySelector('[data-storage-result]').dataset.storageResult,'error');
   assert.doesNotMatch(card.shadowRoot.textContent,/QA_RAW_PROJECTION|Cannot read|TypeError/);
   assert.match(card.shadowRoot.textContent,language==='pl'?/Dane Supervisor niedostępne/:/Supervisor data unavailable/);
  }finally{dom.window.close();}
 });
}

const capacitySelection={used_entity:'sensor.qa_used',total_entity:'sensor.qa_total',scope:'QA data filesystem',same_filesystem:true};
const capacityState=(value,unit='GB')=>({state:String(value),attributes:{device_class:'data_size',unit_of_measurement:unit},last_updated:'2026-10-20T12:00:00Z'});
function selectCapacity(card,used=94,total=100,usedUnit='GB',totalUnit='GB') {
 card._hass.states={'sensor.qa_used':capacityState(used,usedUnit),'sensor.qa_total':capacityState(total,totalUnit)};
 card.setConfig({measured_history:{...capacitySelection}});
}
for(const language of ['en','pl'])test(`selected current capacity is independent of Supervisor and Recorder in ${language}`,async()=>{
 const {dom,card}=fixture();let calls=0;
 try{
  card._hass.callWS=async()=>{calls++;throw new Error('must not request another filesystem');};
  selectCapacity(card);card._hass.language=language;card._lang=language;await card._loadStorageData();card._doUpdateContent();
  const d=card._storageData;assert.equal(calls,0);assert.equal(d.diskUsed,94);assert.equal(d.diskTotal,100);assert.equal(d.diskFree,6);assert.equal(d.usedPercent,94);
  assert.equal(d.freeComputed,true);assert.equal(d.unit,'GB');assert.equal(d.source,'ha_entities');assert.equal(d.scope,capacitySelection.scope);
  assert.deepEqual(Array.from(d.sourceEntityIds),['sensor.qa_used','sensor.qa_total']);assert.equal(d.measuredAt,Date.parse('2026-10-20T12:00:00Z'));
  assert.equal(card._storageResult,'partial');assert.ok(d.categories.every(c=>c.measured===false));assert.equal(d.backupsAvailable,false);assert.equal(d.addonsAvailable,false);
  const content=card.shadowRoot.querySelector('#content');assert.match(content.textContent,/94%/);assert.match(content.textContent,/6.0 GB/);assert.match(content.textContent,/QA data filesystem/);assert.match(content.textContent,/sensor.qa_used/);
  assert.match(content.textContent,language==='pl'?/Wolne \(obliczone\)/:/Free \(calculated\)/);
  assert.match(content.textContent,language==='pl'?/Mało wolnego miejsca/:/Low free space/);
  assert.match(card._renderOverview(d),/stroke:#f44336/);assert.doesNotMatch(card._renderCleanup(d),/Supervisor (reports|podaje)|retention|retencj/);
  assert.doesNotMatch(card._renderBackups(d),/No backups found/);
  card._categoryView='data';assert.match(card._renderOverview(d),language==='pl'?/Niedostępne dla wybranego systemu plików/:/Unavailable for the selected filesystem/);
  // Spec 5.3: >=90 critical, >=80 warning. Each boundary uses real selected entities.
  for(const [used,color] of [[79,'var(--bento-primary)'],[80,'#ff9800'],[89,'#ff9800'],[90,'#f44336']]) {
   card._hass.states['sensor.qa_used']=capacityState(used);card.hass=card._hass;card._doUpdateContent();
   assert.equal(card._storageData.diskUsed,used);assert.ok(Math.abs(card._storageData.usedPercent-used)<1e-9);
   assert.ok(card._renderOverview(card._storageData).includes('stroke:'+color+';'),`capacity ${used}% uses ${color}`);
   const low=language==='pl'?'Mało wolnego miejsca':'Low free space';
   assert.equal(card.shadowRoot.querySelector('#content').textContent.includes(low),used>=90);
  }
 }finally{dom.window.close();}
});
for(const [used,total,unit,totalUnit] of [
 ['unavailable',100,'GB','GB'],['unknown',100,'GB','GB'],['',100,'GB','GB'],['NaN',100,'GB','GB'],[-1,100,'GB','GB'],
 [1,0,'GB','GB'],[101,100,'GB','GB'],[94,100,'%','GB'],[94,100,'GB','unknown'],['Infinity',100,'GB','GB']
])test(`selected invalid capacity ${used}/${total} ${unit}/${totalUnit} never falls back`,async()=>{
 const {dom,card}=fixture();let calls=0;try{
  card._hass.callWS=async()=>{calls++;return {disk_total:200,disk_used:1};};selectCapacity(card,used,total,unit,totalUnit);await card._loadStorageData();card._doUpdateContent();
  assert.equal(calls,0);assert.equal(card._storageResult,'no_data');for(const key of ['diskTotal','diskUsed','diskFree','usedPercent'])assert.equal(card._storageData[key],null);
  assert.doesNotMatch(card.shadowRoot.querySelector('#content').textContent,/NaN|Infinity|Install HA OS/);
 }finally{dom.window.close();}
});
test('current capacity reuses exact binary/decimal normalization and preserves measured zero',async()=>{
 const {dom,card}=fixture();try{
  selectCapacity(card,1,2,'GB','GiB');await card._loadStorageData();assert.equal(card._storageData.diskTotal,2*2**30/1e9);assert.equal(card._storageData.diskFree,(2*2**30-1e9)/1e9);assert.equal(card._storageData.usedPercent,46.5);
  card._hass.states['sensor.qa_used']=capacityState(0);card.hass=card._hass;assert.equal(card._storageData.diskUsed,0);assert.equal(card._storageData.usedPercent,0);
  delete card._hass.states['sensor.qa_total'];card.hass=card._hass;assert.equal(card._storageData.diskTotal,null);
 }finally{dom.window.close();}
});
test('scope, pair confirmation, identity, connection and authority invalidate selected capacity',async()=>{
 const {dom,card}=fixture();try{
  selectCapacity(card);card.hass=card._hass;assert.equal(card._storageData.usedPercent,94);
  card.setConfig({measured_history:{...capacitySelection,scope:'Second filesystem',same_filesystem:false}});assert.equal(card._storageData.diskTotal,null);assert.equal(card._storageData.scope,'Second filesystem');
  card.setConfig({measured_history:{...capacitySelection}});assert.equal(card._storageData.usedPercent,94);
  card._hass.user.id='second-admin';card._hass.states={};card.hass=card._hass;assert.equal(card._storageData.diskTotal,null);
  selectCapacity(card);card._hass.connection={connected:false};card.hass=card._hass;assert.equal(card._storageData,null);
  card._hass.connection={connected:true};card.hass=card._hass;assert.equal(card._storageData.usedPercent,94);
  card._hass.user.is_admin=false;card.hass=card._hass;assert.equal(card._storageData.permissionDenied,true);assert.doesNotMatch(card.shadowRoot.querySelector('#content').textContent,/94%/);
 }finally{dom.window.close();}
});
test('selecting a filesystem invalidates an in-flight Supervisor response',async()=>{
 const {dom,card}=fixture();let release,calls=0;try{
  card._hass.callWS=async()=>{calls++;return new Promise(r=>release=r);};const pending=card._loadStorageData();
  selectCapacity(card);assert.equal(card._storageData.usedPercent,94);release({disk_total:1,disk_used:1});await pending;
  assert.equal(calls,1);assert.equal(card._storageData.source,'ha_entities');assert.equal(card._storageData.diskTotal,100);
 }finally{release?.({});dom.window.close();}
});
test('missing source timestamps remain explicitly unavailable',async()=>{
 const {dom,card}=fixture();try{
  selectCapacity(card);delete card._hass.states['sensor.qa_used'].last_updated;await card._loadStorageData();card._doUpdateContent();
  assert.equal(card._storageData.measuredAt,null);assert.match(card.shadowRoot.querySelector('#content').textContent,/measurement time unavailable/i);
 }finally{dom.window.close();}
});
for(const delta of [{total_entity:undefined},{total_entity:'sensor.qa_used'},{same_filesystem:false},{scope:''}])test(`unconfirmed/incomplete selected pair ${JSON.stringify(delta)} cannot read Supervisor`,async()=>{
 const {dom,card}=fixture();let calls=0;try{
  selectCapacity(card);card._hass.callWS=async()=>{calls++;return {};};card.setConfig({measured_history:{...capacitySelection,...delta}});await card._loadStorageData();
  assert.equal(calls,0);assert.equal(card._storageResult,'no_data');assert.equal(card._storageData.diskTotal,null);
 }finally{dom.window.close();}
});
test('removing the explicit pair returns to the original Supervisor source',async()=>{
 const {dom,card}=fixture();try{
  selectCapacity(card);await card._loadStorageData();card.setConfig({title:'Default host'});await card._loadStorageData();
  assert.equal(card._storageData.source,'supervisor');assert.equal(card._storageData.diskUsed,40);assert.equal(card._storageData.freeComputed,false);assert.equal(card._storageData.diskFree,50);
 }finally{dom.window.close();}
});


// NH-4 source specifications only. Product runtime tests remain with the owner.
for(const variant of ['tile','compact','full'])test(variant+' keeps the selected filesystem, raw source units and calculated free',async()=>{
 const {dom,card}=fixture();try{
  selectCapacity(card,1,2,'GB','GiB');card.setConfig({...card._config,variant});
  await card._loadStorageData();card._doUpdateContent();
  const snapshot=card._storageData;
  assert.equal(snapshot.source,'ha_entities');assert.equal(snapshot.scope,capacitySelection.scope);
  assert.equal(snapshot.diskUsed,1);assert.equal(snapshot.diskTotal,2*2**30/1e9);
  assert.equal(snapshot.diskFree,(2*2**30-1e9)/1e9);assert.equal(snapshot.freeComputed,true);
  assert.deepEqual(Array.from(snapshot.sourceUnits),['GB','GiB']);
  const small=card._smallState();assert.equal(small.d,snapshot);assert.equal(small.status,'partial');
  assert.deepEqual(Array.from(small.times),Array.from(snapshot.sourceMeasuredAt));
  if(variant!=='full'){
   assert.equal(card.shadowRoot.querySelectorAll('.tabs').length,0);
   assert.match(card.shadowRoot.textContent,/calculated/);
   // One open target (role=button) and the administrator's single Refresh quick action.
   assert.equal(card.shadowRoot.querySelectorAll('#storage-small-surface [data-hat-open]').length,1);
   assert.deepEqual([...card.shadowRoot.querySelectorAll('#storage-small-surface button')].map(b=>b.dataset.hatAction),['refresh']);
  }
 }finally{dom.window.close();}
});
for(const value of [0,'unknown','unavailable'])for(const variant of ['tile','compact'])test(variant+' preserves '+value+' without selecting Supervisor',async()=>{
 const {dom,card}=fixture();let calls=0;try{
  card._hass.callWS=async()=>{calls++;throw Error('unexpected Supervisor read');};
  selectCapacity(card,value,100);card.setConfig({...card._config,variant});
  await card._loadStorageData();card._doUpdateContent();
  assert.equal(calls,0);assert.equal(card._storageData.source,'ha_entities');
  assert.equal(card._storageData.scope,capacitySelection.scope);
  const s=card._smallState();
  assert.equal(s.pct,value===0?0:null);
  assert.equal(s.status,value===0?'partial':'no_data');
  const surface=card.shadowRoot.getElementById('storage-small-surface');
  if(value===0)assert.match(surface.textContent,/0%/);
  else {assert.doesNotMatch(surface.textContent,/\b0%/);assert.doesNotMatch(surface.textContent,/No data/);assert.match(surface.textContent,/Waiting for a measurement/);}
 }finally{dom.window.close();}
});
test('small variants preserve Supervisor disk_free as measured, not total minus used',async()=>{
 const {dom,card}=fixture();try{
  await card._loadStorageData();card.setConfig({variant:'compact'});
  assert.equal(card._storageData.diskFree,50);assert.equal(card._storageData.freeComputed,false);
  assert.equal(card._smallState().free,'50.0 GiB');assert.doesNotMatch(card.shadowRoot.getElementById('storage-small-surface').textContent,/calculated/);
 }finally{dom.window.close();}
});
test('new picker is Compact, legacy YAML is Full and grid sizing comes from the shared layout',()=>{
 const {dom,card}=fixture();try{
  const stub=card.constructor.getStubConfig();
  assert.equal(stub.variant,'compact');assert.equal('default_tab' in stub,false,'The window opens on the tab with data, not on a fixed tab');
  assert.equal(card._variant(),'full');assert.equal(card.getCardSize(),6);
  assert.deepEqual(JSON.parse(JSON.stringify(card.getGridOptions())),{columns:12,min_columns:6});
  card.setConfig({variant:'tile'});assert.equal(card.getCardSize(),1);
  assert.deepEqual(JSON.parse(JSON.stringify(card.getGridOptions())),{columns:6,rows:1,min_columns:3,min_rows:1,max_rows:2});
  card.setConfig({variant:'button'});assert.equal(card.getCardSize(),1);
  assert.deepEqual(JSON.parse(JSON.stringify(card.getGridOptions())),{columns:6,rows:1,min_columns:3,min_rows:1,max_rows:1});
  card.setConfig({variant:'compact'});assert.equal(card.getCardSize(),3);
  assert.deepEqual(JSON.parse(JSON.stringify(card.getGridOptions())),{columns:12,rows:'auto',min_rows:2,min_columns:6});
  card.setConfig({variant:'full'});assert.equal(card.getCardSize(),6);
  assert.equal(Object.hasOwn(card.getGridOptions(),'rows'),false);
  card.setConfig({variant:'future-value',false_flag:false,zero:0});
  assert.equal(card._variant(),'full');assert.equal(card._config.variant,'future-value');assert.equal(card._config.false_flag,false);assert.equal(card._config.zero,0);
 }finally{dom.window.close();}
});
test('NH-4 category presentation uses a list below two positive measured categories',()=>{
 const {dom,card}=fixture();try{
  const base={diskTotal:100,diskUsed:0,diskFree:100,usedPercent:0,hostname:'QA',osVersion:'QA'};
  for(const positive of [0,1,2]){
   const categories=[{name:'Backups',size:positive?1:0,measured:true,color:'#888'},
     {name:'Add-ons',size:positive===2?2:0,measured:true,color:'#777'},
     {name:'System & Other',size:0,measured:false,color:'#666'}];
   const page=new JSDOM(card._renderOverview({...base,categories}));
   assert.equal(page.window.document.querySelector('.category-controls').hidden,positive<2);
   if(positive<2){assert.ok(page.window.document.querySelector('.category-data'));assert.match(page.window.document.body.textContent,/Not measured/);}
   page.window.close();
  }
 }finally{dom.window.close();}
});
test('merged resources retain path inventory and positive measured ranking without a disk balance',async()=>{
 const {dom,card}=fixture({'/backups':{backups:[{name:'Remote copy',slug:'remote',size_bytes:2**20,locations:['network']}]}});
 try{
  await card._loadStorageData();card._resourcesOpen=true;
  const page=new JSDOM(card._renderResources(card._storageData));
  assert.ok(page.window.document.querySelector('[data-resources]').open);
  assert.match(page.window.document.body.textContent,/Remote copy/);
  assert.match(page.window.document.body.textContent,/1.0 MiB/);
  assert.match(page.window.document.body.textContent,/different scope|not a complete disk breakdown/);
  assert.match(page.window.document.body.textContent,/path inventory/);
  const backup=Array.from(page.window.document.querySelectorAll('tr')).find(row=>row.textContent.includes('/backup/'));
  assert.match(backup.cells[1].textContent,/N\/A/);page.window.close();
 }finally{dom.window.close();}
});
test('tiny positive selected values remain distinguishable from measured zero in Compact',async()=>{
 const {dom,card}=fixture();try{
  selectCapacity(card,1,2**30,'B','B');card.setConfig({...card._config,variant:'compact'});
  await card._loadStorageData();assert.match(card._smallState().used,/^< /);
  assert.equal(card._storageData.diskUsed,1e-9);
 }finally{dom.window.close();}
});

test('Supervisor values use GiB across card variants', async()=>{
 const {dom,card}=fixture({'/host/info':{disk_total:1,disk_used:0.5,disk_free:0.4}});
 try{await card._loadStorageData();const d=card._storageData;assert.equal(d.unit,'GiB');assert.match(card._renderOverview(d),/1\.0 GiB/);assert.match(card._smallState().used,/GiB/);assert.match(card._renderCleanup(d),/GiB/);assert.match(card._renderFiles(d),/GiB/);}finally{dom.window.close();}
});

test('official addon info without disk_usage remains unmeasured', async()=>{
 const {dom,card}=fixture({'/addons':{addons:[{slug:'example',name:'Example',state:'started'}]},'/addons/example/info':{slug:'example',name:'Example',state:'started',version:'1'}});
 try{await card._loadStorageData();assert.equal(card._storageData.addons[0].measured,false);assert.equal(card._storageData.categories.find(c=>c.name==='Add-ons').measured,false);}finally{dom.window.close();}
});

test('System Monitor discovery requires explicit confirmation and keeps missing measurements unknown',async()=>{
 const {dom,card}=fixture(); const win=dom.window;
 const editor=win.document.createElement('ha-storage-monitor-editor');
 const pair=(mountpoint,used,free,reason='matched')=>({mountpoint,system_monitor:{reason,entity_ids:{used,free}}});
 const states={'sensor.a_used':capacityState(2),'sensor.a_free':capacityState(3),'sensor.b_used':capacityState(4),'sensor.b_free':capacityState(5)};
 const connection={connected:true,addEventListener(){},removeEventListener(){}};
 const hass={language:'en',user:{id:'qa',is_admin:true,is_active:true},connection,states,config:{components:['ha_storage_monitor']},callWS:async()=>({schema_version:1,entry_id:'one',sources:[pair('/config','sensor.a_used','sensor.a_free'),pair('/media','sensor.b_used','sensor.b_free','ambiguous_registry_identity')]})};
 try{
  win.document.body.append(editor);editor.setConfig({backend_entry_id:'one',data_source:'legacy'});editor.hass=hass;let changes=0;editor.addEventListener('config-changed',()=>changes++);
  await editor._loadSystemMonitorSuggestions();
  const options=editor.shadowRoot.querySelector('#cf_system_pair').options;assert.equal(options.length,2);assert.match(options[1].textContent,/\/config/);
  editor.shadowRoot.querySelector('#cf_system_pair').value='0';editor.shadowRoot.querySelector('[data-system-apply]').click();assert.equal(changes,0);
  editor.shadowRoot.querySelector('#cf_system_confirm').checked=true;editor.shadowRoot.querySelector('[data-system-apply]').click();assert.equal(changes,1);
  assert.equal(editor._config.measured_history.free_entity,'sensor.a_free');assert.equal(editor._config.data_source,'legacy');
  card._hass={...hass};card.setConfig(editor._config);await card._loadStorageData();assert.equal(card._storageData.diskUsed,2);assert.equal(card._storageData.diskFree,3);assert.equal(card._storageData.diskTotal,null);assert.equal(card._storageData.usedPercent,null);assert.equal(card._trendConfig().valid,false);
  assert.match(card._renderOverview(card._storageData),/3.0 GB/);
  states['sensor.a_free']=capacityState('unavailable');await card._loadStorageData();assert.equal(card._storageData.diskUsed,null);assert.equal(card._storageData.diskFree,null);
  assert.ok(editor.shadowRoot.querySelector('[data-system-apply]').disabled);
 }finally{editor.remove();win.close();}
});

for (const initial of [
 {data_source:'native',backend_entry_id:'one',backend_source:'disk-a'},
 {backend_entry_id:'one',backend_source:'disk-a'},
 {data_source:'native'},
 {backend_entry_id:'one'}
]) test('native choice is preserved until switching mode and confirming a discovered pair: '+JSON.stringify(initial),async()=>{
 const {dom}=fixture(), w=dom.window, editor=w.document.createElement('ha-storage-monitor-editor');
 const states={'sensor.a_used':capacityState(2),'sensor.a_free':capacityState(3)};
 const hass={language:'en',user:{id:'qa',is_admin:true,is_active:true},connection:{connected:true,addEventListener(){},removeEventListener(){}},states,config:{components:['ha_storage_monitor']},callWS:async()=>({schema_version:1,entry_id:'one',sources:[{mountpoint:'/config',system_monitor:{reason:'matched',entity_ids:{used:'sensor.a_used',free:'sensor.a_free'}}}]})};
 try{
  w.document.body.append(editor);editor.setConfig(initial);editor.hass=hass;let changes=0;editor.addEventListener('config-changed',()=>changes++);
  await editor._loadSystemMonitorSuggestions();
  let pair=editor.shadowRoot.querySelector('#cf_system_pair');pair.value='0';pair.dispatchEvent(new w.Event('change',{bubbles:true}));
  editor.shadowRoot.querySelector('#cf_system_confirm').checked=true;
  const apply=editor.shadowRoot.querySelector('[data-system-apply]');assert.equal(apply.disabled,true);apply.disabled=false;apply.click();
  assert.equal(changes,0);assert.equal(editor._config.data_source,initial.data_source);assert.equal(editor._config.backend_source,initial.backend_source);
  let mode=editor.shadowRoot.querySelector('#cf_data_source');mode.value='legacy';mode.dispatchEvent(new w.Event('change',{bubbles:true}));
  mode=editor.shadowRoot.querySelector('#cf_data_source');pair=editor.shadowRoot.querySelector('#cf_system_pair');
  assert.equal(mode.value,'legacy');assert.equal(pair.value,'0');assert.equal(editor.shadowRoot.querySelector('#cf_backend_source').value,initial.backend_source || 'auto');
  editor.shadowRoot.querySelector('#cf_system_confirm').checked=true;editor.shadowRoot.querySelector('[data-system-apply]').click();
  assert.equal(editor._config.measured_history.used_entity,'sensor.a_used');assert.equal(editor._config.backend_source,initial.backend_source);assert.equal(changes,2);
 }finally{editor.remove();w.close();}
});

test('missing System Monitor sources endpoint reports a read error',async()=>{
 const {dom}=fixture(),w=dom.window,editor=w.document.createElement('ha-storage-monitor-editor');
 try{w.document.body.append(editor);editor.setConfig({});editor.hass={language:'en',user:{id:'qa',is_admin:true},connection:{connected:true,addEventListener(){},removeEventListener(){}},states:{},config:{components:[]},callWS:async()=>{throw Object.assign(new Error('unknown command'),{code:'unknown_command'});}};
 await editor._loadSystemMonitorSuggestions();const status=editor.shadowRoot.querySelector('[role=status]');assert.match(status?.textContent||'',/could not be loaded/i);assert.doesNotMatch(editor.shadowRoot.textContent,/No unambiguous active pair found/);
 }finally{editor.remove();w.close();}
});
test('cleanup identifies the actual capacity source at ordinary and warning levels',()=>{
 const {dom,card}=fixture();try{
  for(const lang of ['en','pl']) for(const usedPercent of [67,85]) {
   card._lang=lang;
   for(const [source,hostname,expected] of [
    ['local_fs_samples','/config',/\/config/], ['local_fs_samples','/',lang==='pl'?/System plików procesu HA \(\/\)/:/filesystem.*\(\/\)/i],
    ['ha_entities','QA data',lang==='pl'?/Wybrany system plików/:/Selected filesystem/],
    ['supervisor','QA host',/Supervisor/], ['other','QA host',lang==='pl'?/Wybrane źródło/:/Selected source/]
   ]) {
    const d={source,hostname,usedPercent,diskFree:12,unit:'GB',backups:[],addons:[],backupsAvailable:false};
    const html=card._renderCleanup(d);assert.match(html,expected);
    if(source!=='supervisor')assert.doesNotMatch(html,/Supervisor/);
    assert.doesNotMatch(html,/retention|retencj|delete|usuń/i);
   }
  }
 }finally{dom.window.close();}
});

test('backup category counts only proven local copies while inventory retains remote sizes',async()=>{
 const mib=2**20;
 const cases=[
  ['local attributes', [{name:'local',location:null,locations:[null],size_bytes:9*mib,location_attributes:{'.local':{size_bytes:3*mib}}}], 3,true,false],
  ['mixed external main', [{name:'mixed',location:'network',locations:['network',null],size_bytes:9*mib,location_attributes:{'.local':{size_bytes:2*mib}}}], 2,true,false],
  ['remote only', [{name:'remote',location:'network',locations:['network'],size_bytes:9*mib}], 0,true,false],
  ['unknown locations', [{name:'unknown',size_bytes:9*mib}], 0,false,true],
  ['known and unknown', [{name:'local',location:null,size_bytes:mib},{name:'unknown',size_bytes:9*mib}], 1,true,true],
  ['local zero', [{name:'zero',location:null,locations:[null],location_attributes:{'.local':{size_bytes:0}}}], 0,true,false],
  ['local size missing', [{name:'missing',location:null,locations:[null]}], 0,false,true],
  ['legacy local bytes', [{name:'legacy',location:null,size_bytes:4*mib}], 4,true,false],
  ['legacy float only', [{name:'legacy',location:null,size:4}], 0,false,true],
  ['mixed no local size', [{name:'mixed',location:'network',locations:['network',null],size_bytes:9*mib}], 0,false,true],
  ['contradictory location', [{name:'invalid',location:null,locations:['network'],size_bytes:mib}], 0,false,true],
  ['invalid location', [{name:'invalid',location:7,locations:['network'],size_bytes:mib}], 0,false,true],
  ['empty inventory', [], 0,true,false]
 ];
 for(const [name,backups,size,measured,partial] of cases){
  const {dom,card}=fixture({'/backups':{backups}});try{
   await card._loadStorageData();const d=card._storageData,c=d.categories.find(x=>x.name==='Backups');
   assert.equal(c.size,size,name+' size');assert.equal(c.measured,measured,name+' measured');assert.equal(c.partial,partial,name+' partial');
   assert.match(card._categorySource(c),/local/i,name+' scope');
   if(name==='remote only')assert.equal(d.backups[0].size,9,name+' inventory retained');
  }finally{dom.window.close();}
 }
});
test('narrow cards label every stacked table value with its column name',async()=>{
 const {dom,card}=fixture({'/backups':{backups:[{name:'Labelled Backup',slug:'qa',size_bytes:2**20,date:'2026-10-06',type:'full'}]}});
 try{await card._loadStorageData();card.setActiveTab('backups');card._doUpdateContent();
  const row=[...card.shadowRoot.querySelectorAll('.entity-table tbody tr')].find(r=>r.textContent.includes('Labelled Backup'));
  assert.ok(row,'backup row rendered');assert.equal(row.cells[1].dataset.label,'Main copy size');assert.equal(row.cells[2].dataset.label,'Date');
  const css=[...card.shadowRoot.querySelectorAll('style')].map(s=>s.textContent).join('\n');
  assert.match(css,/\.table-container:not\(:has\(tbody tr\)\) \{display:none;\}/);assert.match(css,/\.entity-table td\[data-label\]:not\(:first-child\)::before \{content:attr\(data-label\)/);
 }finally{dom.window.close();}
});
