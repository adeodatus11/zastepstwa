const {test}=require('node:test');
const assert=require('node:assert/strict');
const {defaults,normalize,resolve,validate,tvAddress}=require('./displays.cjs');
const opts={idleSeconds:60,tvFrame:0,autostart:true,keepAwake:true};
const laptop={id:1,bounds:{x:0,y:0,width:1366,height:768}},tv={id:2,bounds:{x:1366,y:0,width:1920,height:1080}};
test('domyślnie ekran główny = kiosk, drugi = TV',()=>{assert.deepEqual(defaults([laptop,tv],1),{kioskDisplayId:1,tvDisplayId:2,...opts});});
test('odłączenie TV nie przenosi go na kiosk; powrót przywraca przypisanie',()=>{
 const config={kioskDisplayId:1,tvDisplayId:2};
 assert.deepEqual(resolve(config,[laptop],1),{kiosk:laptop,tv:null});
 assert.deepEqual(resolve(config,[tv,laptop],1),{kiosk:laptop,tv});
});
test('po zamianie ekranów brak monitora kiosku nie tworzy dwóch widoków na jednym ekranie',()=>{
 assert.deepEqual(resolve({kioskDisplayId:2,tvDisplayId:1},[laptop],1),{kiosk:laptop,tv:null});
});
test('walidacja wymaga różnych istniejących ekranów; TV można wyłączyć',()=>{
 assert.throws(()=>validate({kioskDisplayId:1,tvDisplayId:1,...opts},[laptop,tv]));
 assert.throws(()=>validate({kioskDisplayId:1,tvDisplayId:3,...opts},[laptop,tv]));
 assert.throws(()=>validate({kioskDisplayId:'1',tvDisplayId:2,...opts},[laptop,tv]));
 assert.throws(()=>validate({kioskDisplayId:1,tvDisplayId:2,...opts,idleSeconds:7},[laptop,tv]));
 assert.throws(()=>validate({kioskDisplayId:1,tvDisplayId:2,...opts,tvFrame:500},[laptop,tv]));
 assert.throws(()=>validate({kioskDisplayId:1,tvDisplayId:2,...opts,autostart:'tak'},[laptop,tv]));
 assert.deepEqual(validate({kioskDisplayId:1,tvDisplayId:null,...opts},[laptop]),{kioskDisplayId:1,tvDisplayId:null,...opts});
});
test('ustawienia z wersji 1.2.0 dostają domyślne opcje',()=>{
 assert.deepEqual(normalize({kioskDisplayId:1,tvDisplayId:2}),{kioskDisplayId:1,tvDisplayId:2,...opts});
 assert.equal(normalize({kioskDisplayId:1,tvDisplayId:2,idleSeconds:120}).idleSeconds,120);
 assert.throws(()=>normalize({kioskDisplayId:1,tvDisplayId:1}));
});
test('adres TV przekazuje margines do tv.html',()=>{
 assert.equal(tvAddress('https://nauczyciel.szkolamistrzow.info/',20),'https://nauczyciel.szkolamistrzow.info/tv.html?top=20&bottom=20&left=20&right=20');
});
