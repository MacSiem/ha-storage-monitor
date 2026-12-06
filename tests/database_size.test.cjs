// S1: the Recorder database category used to read "Not measured" on every
// installation. The size now comes from the integration's database_size sensor.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const SOURCE=readFileSync(path.join(__dirname,'../ha-storage-monitor.js'),'utf8');
const DB_ID='sensor.storage_monitor_database_size';
function dbState(state,unit='MiB',engine='sqlite'){
 return {entity_id:DB_ID,state,attributes:{device_class:'data_size',unit_of_measurement:unit,engine,reason:null}};
}
function fixture(states={},entities){
 const dom=new JSDOM('',{runScripts:'dangerously',pretendToBeVisual:true,url:'http://localhost/'});
 dom.window.eval(SOURCE);
 const card=dom.window.document.createElement('ha-storage-monitor');card.setConfig({title:'QA'});
 card._hass={language:'en',states,entities:entities??{[DB_ID]:{entity_id:DB_ID,platform:'ha_storage_monitor',translation_key:'database_size'}},
  user:{is_admin:true,id:'qa'},callWS:async m=>({'/host/info':{disk_total:100,disk_used:40,disk_free:50},'/os/info':{version:'QA'},'/addons':{addons:[]},'/backups':{backups:[]},'recorder/info':{recording:true},'config_entries/get':[]}[m.endpoint||m.type]||{})};
 card._updateContent=()=>{};card._render();return {dom,card};
}
const category=card=>[...card.shadowRoot.querySelectorAll('.cat-item,.category-data-row')].map(row=>row.textContent).find(text=>/Database \(Recorder\)/.test(text))||'';

test('database category shows the measured Recorder size from the integration sensor',async()=>{
 const {dom,card}=fixture({[DB_ID]:dbState('512.5')});
 try{
  await card._loadStorageData();card._activeTab='overview';card._doUpdateContent();
  const text=category(card)||card.shadowRoot.textContent;
  assert.match(text,/512\.5 MiB/);
  assert.doesNotMatch(category(card),/Not measured/);
  // The stored Supervisor data is untouched; the size is a render-time overlay.
  assert.equal(card._storageData.categories.find(c=>c.name==='Database (Recorder)').measured,false);
  // SQLite is a single file and is ranked with the other measured items.
  assert.match(card._renderTopConsumers(card._withDatabaseSize(card._storageData)),/home-assistant_v2\.db/);
 }finally{dom.window.close();}
});

test('database size converts the sensor unit and names a non-SQLite engine without a file row',async()=>{
 const {dom,card}=fixture({[DB_ID]:dbState('1.5','GiB','postgresql')});
 try{
  await card._loadStorageData();const d=card._withDatabaseSize(card._storageData);
  const db=d.categories.find(c=>c.name==='Database (Recorder)');
  assert.equal(db.measured,true);assert.equal(db.size,1536);
  assert.match(card._categorySource(db),/postgresql/);
  assert.equal(d.dbSizeMB,0);assert.doesNotMatch(card._renderTopConsumers(d),/home-assistant_v2\.db/);
 }finally{dom.window.close();}
});

for(const [name,states,entities] of [
 ['without the integration sensor',{},{}],
 ['while the sensor is unavailable',{[DB_ID]:dbState('unavailable')},undefined],
 ['with a malformed value',{[DB_ID]:dbState('-3')},undefined],
 ['with a foreign sensor of the same id',{[DB_ID]:dbState('80')},{[DB_ID]:{entity_id:DB_ID,platform:'other',translation_key:'database_size'}}],
])test(`database category stays not measured ${name}`,async()=>{
 const {dom,card}=fixture(states,entities);
 try{
  await card._loadStorageData();card._activeTab='overview';card._doUpdateContent();
  assert.match(category(card),/Not measured/);
  assert.equal(card._withDatabaseSize(card._storageData),card._storageData);
 }finally{dom.window.close();}
});
