(function(){
 const DB = window.__DB || (window.__DB = { docs: (window.__SEED || []) }); window.__RPC = window.__RPC || [];
 const ROSTER = [{id:'ben',name:'Ben W.',area:'Manager',role:'manager',side:'',hasPin:true,fin:true,maxRun:4},{id:'jose',name:'Jose',area:'Shipping',role:'operator',side:'metal',hasPin:true,maxRun:1},{id:'marety',name:'Marty B.',area:'Quality',role:'approver',side:'',hasPin:true,maxRun:1},{id:'paul',name:'Paul T.',area:'Metal supervisor',role:'approver',side:'metal',hasPin:true,maxRun:1}];
 function q(table){ const f={}; let up=null; const api={ select(){return api;}, order(){return api;}, limit(){return api;}, in(){return api;}, gte(){return api;}, lte(){return api;}, neq(){return api;}, is(){return api;}, ilike(){return api;}, insert(){return Promise.resolve({error:null});}, update(){return api;}, delete(){return api;}, eq(k,v){f[k]=v;return api;}, range(){return api;}, maybeSingle(){ api._one=true; return api;},
   upsert(row){ up=row; const i=DB.docs.findIndex(d=>d.col===row.col&&d.id===row.id); if(i>=0)DB.docs[i]=row; else DB.docs.push(row); return Promise.resolve({error:null}); },
   then(res,rej){ if(window.__FAIL) return Promise.resolve({data:null,error:{message:'offline'}}).then(res,rej); let rows=DB.docs.filter(d=>Object.keys(f).every(k=>d[k]===f[k])); const data= api._one ? (rows[0]||null) : rows; return Promise.resolve({data,error:null}).then(res,rej);} }; return api; }
 const sb = { auth:{ signInWithPassword:async()=>({error:null}), getSession:async()=>({data:{session:{user:{email:'t@t'}}}}), onAuthStateChange(){}, signOut:async()=>({}) },
   realtime:{ setAuth(){} }, from:(t)=>q(t), channel(){ const c={ on(){return c;}, subscribe(){return c;} }; return c; }, removeChannel(){},
   rpc:async(n,p)=>{ window.__RPCN=(window.__RPCN||0)+1; if(window.__FAIL) return {data:null,error:{message:'offline'}}; window.__RPC.push([n,p]); if(n==='staff_roster')return {data:ROSTER,error:null}; if(n==='acquire_lease') return {data:true,error:null}; if(n==='po_lookup') return {data:(window.__PO||[]),error:null}; if(n==='vendor_lookup') return {data:[],error:null}; return {data:null,error:null}; },
   storage:{ from(){ return { download:async()=>({data:new Blob()}), upload:async()=>({error:null}), getPublicUrl:()=>({data:{publicUrl:''}}) }; } }, functions:{ invoke:async()=>({}) } };
 window.supabase = { createClient: () => sb };
})();
