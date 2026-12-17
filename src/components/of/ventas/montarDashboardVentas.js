// Dashboard de ventas: es el código del artefacto "Dashboard Ventas" casi sin cambios (HTML + JS sin React).
// Se monta dentro de `root`; los datos vienen de Supabase (tabla ventas_odoo) en vez de venir incrustados.
//   opts.base        { C: clientes[], P: productos[], R: [empresa, iCliente, iProducto, mes, valor, cantidad][] }  (filas de origen 'base')
//   opts.snapshot    { docs: [{ data() { return { empresa, mes, filas, archivo, subido } } }] }                 (meses cargados desde Odoo)
//   opts.actualizarOdoo () => Promise<resultado[]> | null (botón "Actualizar desde Odoo", solo ADMIN)   ·   opts.alGuardar () => Promise (recarga los meses)
// Los datos se actualizan solos desde Odoo cada 15 min (función ventas-odoo); ya no se suben Excel.

export function montarDashboardVentas(root, opts){
  var limpiezas=[];
  function alRedimensionar(fn){window.addEventListener('resize',fn);limpiezas.push(function(){window.removeEventListener('resize',fn)})}

  var store={get:function(k){try{return localStorage.getItem(k)}catch(e){return null}},set:function(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
  // Pestañas
  var tabs={resumen:document.getElementById('tab-resumen'),analisis:document.getElementById('tab-analisis')};
  function show(id){
    Object.keys(tabs).forEach(function(k){
      tabs[k].setAttribute('aria-selected',k===id?'true':'false');
      document.getElementById(k).hidden=k!==id;
    });
    window.scrollTo(0,0);
  }
  tabs.resumen.onclick=function(){show('resumen')};
  tabs.analisis.onclick=function(){show('analisis')};

  var D=opts.base;
  // ===== Datos =====
  // Base: D (Feisen + FC, abr–27 oct 2026, venta neta sin IVA). Encima van los meses cargados desde Odoo (db "ventas").
  // Mes como número continuo: 2026-04 = 4, 2026-12 = 12, 2027-01 = 13.
  var NOM=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  var ABR=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  function yOf(m){return 2026+Math.floor((m-1)/12)}
  function moOf(m){return ((m-1)%12+12)%12}
  function mOfYm(ym){var p=ym.split('-');return (+p[0]-2026)*12+(+p[1])}
  function ymOf(m){return yOf(m)+'-'+String(moOf(m)+1).padStart(2,'0')}
  var MULTI=false;
  function MN(m){return NOM[moOf(m)]+(MULTI?' '+yOf(m):'')}
  function MS(m){return ABR[moOf(m)]+(MULTI?' '+String(yOf(m)).slice(2):'')}
  var BASE_DAYS=27,BASE_M=10,MD=31;
  // Mes en curso (se actualiza solo desde Odoo cada 15 min): se trata como parcial, al día de hoy
  var HOY=new Date(),M_HOY=(HOY.getFullYear()-2026)*12+HOY.getMonth()+1;
  var CO='all',CO_LBL={all:'Consolidado Feisen + FC',fe:'Feisen',fc:'FC'};
  function inCo(r){return CO==='all'||(CO==='fe'?r[0]===0:r[0]===1)}
  // fila base: [empresa, cliente, producto, mes, valor, cantidad, origen 'b' base | 'u' cargado]
  var BASE=D.R.map(function(r){return [r[0],D.C[r[1]],D.P[r[2]],r[3],r[4],r[5],'b']});
  var UP={};
  var R=[],ALL=[];
  // fila de análisis: [cliente, producto, mes, empresa, valor, 0, cantidad, nº mes]
  function rebuildRows(){
    var over={};Object.keys(UP).forEach(function(k){var u=UP[k];over[u.co+'|'+u.m]=1});
    R=BASE.filter(function(r){return !over[r[0]+'|'+r[3]]});
    Object.keys(UP).forEach(function(k){var u=UP[k];u.filas.forEach(function(f){R.push([u.co,f.c,f.p,u.m,f.v,f.q,'u'])})});
    var ys={};R.forEach(function(r){ys[yOf(r[3])]=1});MULTI=Object.keys(ys).length>1;
    ALL=R.map(function(r){return [r[1],r[2],MN(r[3]),r[0],r[4],0,r[5],r[3]]});
  }
  // Meses y etiquetas según la empresa elegida
  var MONTHS=[],LAST=BASE_M,PREV=[],JS=[],PARTIAL=false,DAYS=MD,FAC=1;
  var PERIODO='',ALL_S='',ALL_L='',PREV_S='',PREV_L='',JS_S='',JS_L='',LAST_LBL='';
  function rngS(a){return a.length?(a.length>1?MS(a[0])+'–'+MS(a[a.length-1]):MS(a[0])):'—'}
  function rngL(a){return a.length?(a.length>1?MN(a[0]).toLowerCase()+' a '+MN(a[a.length-1]).toLowerCase():MN(a[0]).toLowerCase()):'—'}
  function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
  function derive(){
    var ms={};R.forEach(function(r){if(inCo(r))ms[r[3]]=1});
    MONTHS=Object.keys(ms).map(Number).sort(function(a,b){return a-b});
    if(!MONTHS.length)MONTHS=[BASE_M];
    LAST=MONTHS[MONTHS.length-1];
    PREV=MONTHS.filter(function(m){return m<LAST}).slice(-6);
    JS=PREV.slice(-3);
    MD=new Date(yOf(LAST),moOf(LAST)+1,0).getDate();
    var baseP=LAST===BASE_M&&R.some(function(r){return inCo(r)&&r[3]===BASE_M&&r[6]==='b'});
    PARTIAL=baseP||LAST===M_HOY;
    DAYS=baseP?BASE_DAYS:(PARTIAL?HOY.getDate():MD);FAC=PARTIAL?MD/DAYS:1;
    ALL_S=rngS(MONTHS);ALL_L=rngL(MONTHS);PREV_S=rngS(PREV);PREV_L=rngL(PREV);JS_S=rngS(JS);JS_L=rngL(JS);
    PERIODO=cap(rngL(MONTHS).replace(' a ',' – '))+(MULTI?'':' '+yOf(LAST))+(PARTIAL?' · al '+DAYS+'/'+String(moOf(LAST)+1).padStart(2,'0'):'');
    LAST_LBL=MN(LAST)+(PARTIAL?' al '+DAYS:'');
  }
  var SD='Sin detalle',DATA={rows:[]};
  var cop=function(n){return (n<0?'-':'')+'$'+Math.round(Math.abs(n)).toLocaleString('es-CO')};
  var copS=function(n){var a=Math.abs(n),g=n<0?'-':'';if(a>=1e9)return g+'$'+(a/1e9).toLocaleString('es-CO',{maximumFractionDigits:1})+' mil M';if(a>=1e6)return g+'$'+(a/1e6).toLocaleString('es-CO',{maximumFractionDigits:1})+' M';if(a>=1e3)return g+'$'+Math.round(a/1e3).toLocaleString('es-CO')+' mil';return cop(n)};
  var num=function(n){return Math.round(n).toLocaleString('es-CO')};
  var F={mes:'',prod:'',cli:''};
  var IDX={prod:1,cli:0,mes:2};
  var LABEL={mes:'Mes',prod:'Producto',cli:'Cliente'};
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function match(r,skip){return Object.keys(F).every(function(k){return k===skip||!F[k]||r[IDX[k]]===F[k]})}
  function group(rows,i,m){var g={};rows.forEach(function(r){g[r[i]]=(g[r[i]]||0)+r[m]});return Object.keys(g).map(function(k){return [k,g[k]]}).sort(function(a,b){return b[1]-a[1]})}
  function creditNote(){
    var n=0,s=0;R.forEach(function(r){if(inCo(r)&&r[4]<0&&r[6]==='b'){n++;s+=r[4]}});
    var ups=Object.keys(UP).map(function(k){return UP[k]}).filter(function(u){return CO==='all'||(CO==='fe'?u.co===0:u.co===1)}).sort(function(a,b){return a.m-b.m||a.co-b.co});
    return (n?'En los datos de origen se restaron '+n+' notas crédito por '+copS(-s)+'; los meses traídos de Odoo también las restan. ':'')+(ups.length?'Meses cargados desde Odoo (el mes en curso se actualiza solo cada 15 minutos): '+ups.map(function(u){return MS(u.m)+' '+(u.co?'FC':'Feisen')}).join(', ')+'. ':'')+' Los productos de los dos Odoo se unificaron por nombre (sin el código [010] de Feisen) para que sumen juntos; un cliente con el mismo nombre en Feisen y FC se suma en el consolidado. '+(PARTIAL?MN(LAST)+' llega hasta el '+DAYS+'/'+String(moOf(LAST)+1).padStart(2,'0')+'/'+yOf(LAST)+'.':'');
  }

  // ===== Gráfica mes a mes (compartida) =====
  function mmChart(el,lgd,fe,fc,opt){
    var W=el.clientWidth,H=el.clientHeight;if(!W)return;
    var both=CO==='all',tot={};MONTHS.forEach(function(m){tot[m]=(fe[m]||0)+(fc[m]||0)});
    var avg=0;PREV.forEach(function(m){avg+=tot[m]||0});avg/=PREV.length||1;
    var proj=(tot[LAST]||0)*FAC,cols=MONTHS.slice();if(opt.proj&&PARTIAL)cols.push('p');
    var max=Math.max.apply(null,cols.map(function(c){return c==='p'?proj:tot[c]}).concat([avg,1]))*1.14;
    var ml=52,mr=6,mt=24,mb=40,pw=W-ml-mr,ph=H-mt-mb,step=pw/cols.length,bw=Math.min(60,step*0.64);
    var y=function(v){return mt+ph-Math.max(0,v)/max*ph};
    var small=step<62;
    var lab=function(v){return small?(v/1e6).toLocaleString('es-CO',{maximumFractionDigits:0})+' M':copS(v)};
    var cF=both?'var(--blue)':(CO==='fe'?'var(--blue)':'var(--red)');
    var s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Ventas mes a mes">';
    [0,0.5,1].forEach(function(t){var v=max/1.14*t;s+='<line class="grid" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text class="ax" x="'+(ml-6)+'" y="'+(y(v)+4)+'" text-anchor="end">'+copS(v)+'</text>'});
    cols.forEach(function(c,i){
      var cx=ml+step*i+step/2,x=cx-bw/2,v=c==='p'?proj:tot[c];
      var dim=opt.sel&&c!=='p'&&MN(c)!==opt.sel;
      var g='<g'+(dim?' opacity=".4"':'')+'>';
      if(c==='p'){g+='<rect class="proj" x="'+x+'" y="'+y(v)+'" width="'+bw+'" height="'+(mt+ph-y(v))+'" rx="4"><title>'+MN(LAST)+' proyectado al '+MD+': '+cop(v)+'</title></rect>'}
      else{
        var a=Math.max(0,both?fe[c]||0:v),b=both?Math.max(0,fc[c]||0):0,ya=y(a),yb=y(a+b);
        var tip='<b>'+MN(c)+(c===LAST&&PARTIAL?' (al '+DAYS+')':'')+'</b>'+(both?'Feisen '+copS(fe[c]||0)+'<br>FC '+copS(fc[c]||0)+'<br>Total ':'')+cop(v);
        var attrs=opt.click?' class="bar-h" data-pk="mes" data-pv="'+MN(c)+'" data-tip="'+esc(tip)+'"':'';
        g+='<g'+attrs+'><rect x="'+x+'" y="'+ya+'" width="'+bw+'" height="'+(mt+ph-ya)+'" fill="'+cF+'"'+(b?'':' rx="4"')+'/>';
        if(b)g+='<rect x="'+x+'" y="'+yb+'" width="'+bw+'" height="'+(ya-yb)+'" fill="var(--red)"/>';
        g+='<rect x="'+x+'" y="'+mt+'" width="'+bw+'" height="'+ph+'" fill="transparent">'+(opt.click?'':'<title>'+MN(c)+': '+cop(v)+(both?' (Feisen '+cop(fe[c]||0)+' · FC '+cop(fc[c]||0)+')':'')+'</title>')+'</rect></g>';
      }
      g+='<text class="vlab" x="'+cx+'" y="'+(y(v)-7)+'" text-anchor="middle"'+(small?' style="font-size:11px"':'')+'>'+lab(v)+'</text>';
      g+='<text class="clab" x="'+cx+'" y="'+(mt+ph+17)+'" text-anchor="middle">'+(c==='p'?MS(LAST):MS(c))+'</text>';
      if(c==='p'||(c===LAST&&PARTIAL))g+='<text class="csub" x="'+cx+'" y="'+(mt+ph+31)+'" text-anchor="middle">'+(c==='p'?'proyect.':'al '+DAYS)+'</text>';
      s+=g+'</g>';
    });
    if(PREV.length)s+='<line class="avg" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+y(avg)+'" y2="'+y(avg)+'"/>';
    el.innerHTML=s+'</svg>';
    lgd.innerHTML=(both?'<span><i class="k-fe"></i>Feisen</span><span><i class="k-fc"></i>FC</span>':'<span><i class="'+(CO==='fe'?'k-fe':'k-fc')+'"></i>'+CO_LBL[CO]+'</span>')+(opt.proj&&PARTIAL?'<span><i class="k-pr"></i>'+MN(LAST)+' proyectado</span>':'')+(PREV.length?'<span><i class="k-av"></i>Prom. '+PREV_S+' '+copS(avg)+'</span>':'');
  }

  // ===== Análisis de ventas =====
  var SLOTS=8;
  var RANK={};
  function ranks(){
    ['prod','cli'].forEach(function(k){RANK[k]={};group(DATA.rows.filter(function(r){return r[IDX[k]]!==SD}),IDX[k],4).forEach(function(x,i){RANK[k][x[0]]=i<SLOTS?i+1:0})});
  }
  function slot(k,v){return RANK[k][v]||0}

  var sel={};
  ['mes','prod','cli'].forEach(function(k){
    sel[k]=document.getElementById('f-'+k);
    if(k==='mes')sel[k].addEventListener('change',function(){F[k]=sel[k].value;render()});
    else buscador(k);
  });
  // Producto y cliente: buscador propio (no la lista del navegador). No muestra nada hasta que se
  // escribe; luego solo las coincidencias (sin importar tildes), máximo SUG_MAX. Flechas + Enter o clic.
  var LISTA={prod:[],cli:[]},SUG_MAX=8;
  function sinTilde(s){return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()}
  function buscador(k){
    var inp=sel[k],box=document.getElementById('sug-'+k),items=[],act=0;
    function cerrar(){box.hidden=true;inp.setAttribute('aria-expanded','false')}
    function elegir(v){F[k]=v;inp.value=v;cerrar();render()}
    function pintar(){
      var t=sinTilde(inp.value.trim());
      if(!t){cerrar();return}
      var todos=LISTA[k].filter(function(v){return sinTilde(v).indexOf(t)>-1});
      items=todos.slice(0,SUG_MAX);act=Math.min(act,Math.max(items.length-1,0));
      box.innerHTML=items.length?items.map(function(v,i){return '<button type="button" role="option" title="'+esc(v)+'" data-sv="'+esc(v)+'"'+(i===act?' class="on" aria-selected="true"':'')+'>'+esc(v)+'</button>'}).join('')+(todos.length>items.length?'<p class="sug-mas">y '+(todos.length-items.length)+' más · sigue escribiendo</p>':''):'<p class="sug-mas">Sin coincidencias</p>';
      box.hidden=false;inp.setAttribute('aria-expanded','true');
    }
    inp.addEventListener('input',function(){act=0;if(!inp.value&&F[k]){F[k]='';render()}pintar()});
    inp.addEventListener('focus',function(){if(inp.value&&inp.value!==F[k])pintar()});
    inp.addEventListener('keydown',function(e){
      if(box.hidden&&e.key!=='Escape')return;
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();act=(act+(e.key==='ArrowDown'?1:-1)+items.length)%Math.max(items.length,1);pintar()}
      else if(e.key==='Enter'){e.preventDefault();if(items[act])elegir(items[act])}
      else if(e.key==='Escape'){cerrar();inp.value=F[k]}
    });
    // mousedown para que el clic llegue antes de que el campo pierda el foco
    box.addEventListener('mousedown',function(e){var b=e.target.closest('[data-sv]');e.preventDefault();if(b)elegir(b.dataset.sv)});
    inp.addEventListener('blur',function(){setTimeout(function(){cerrar();if(inp.value!==F[k])inp.value=F[k]},120)});
  }
  function fillSelects(){['mes','prod','cli'].forEach(function(k){
    var vals={};DATA.rows.forEach(function(r){if(r[IDX[k]]!==SD)vals[r[IDX[k]]]=1});
    var list=k==='mes'?MONTHS.map(function(m){return MN(m)}).filter(function(m){return vals[m]}):Object.keys(vals).sort(function(a,b){return a.localeCompare(b,'es')});
    if(k!=='mes'){LISTA[k]=list;return}
    sel[k].innerHTML='<option value="">'+cap(ALL_L.replace(' a ',' – '))+'</option>'+list.map(function(v){return '<option>'+esc(v)+'</option>'}).join('');
  })}
  function setF(k,v){F[k]=F[k]===v?'':v;sel[k].value=F[k];render()}
  document.getElementById('f-clear').onclick=function(){Object.keys(F).forEach(function(k){F[k]='';sel[k].value=''});render()};

  // Tooltip
  var tip=document.getElementById('tip');
  function showTip(e,html){tip.innerHTML=html;tip.hidden=false;var x=e.clientX+14,y=e.clientY+14;var w=tip.offsetWidth,h=tip.offsetHeight;if(x+w>innerWidth-8)x=e.clientX-w-14;if(y+h>innerHeight-8)y=e.clientY-h-14;tip.style.left=x+'px';tip.style.top=y+'px'}
  function hideTip(){tip.hidden=true}

  // Barras
  function bars(el,k,m,n,fmt){
    var rows=DATA.rows.filter(function(r){return match(r,k)&&r[IDX[k]]!==SD});
    var g=group(rows,IDX[k],m).filter(function(x){return x[1]>0});
    var tot=g.reduce(function(s,x){return s+x[1]},0);
    var top=g.slice(0,n);
    if(F[k]&&!top.some(function(x){return x[0]===F[k]})){var f=g.find(function(x){return x[0]===F[k]});if(f)top.push(f)}
    var max=top.length?top[0][1]:1;
    el.innerHTML=top.length?top.map(function(x){
      var pct=tot?Math.round(x[1]/tot*100):0;
      var cls='brow'+(F[k]===x[0]?' sel':(F[k]?' dim':''));
      return '<button type="button" class="'+cls+'" data-k="'+k+'" data-v="'+esc(x[0])+'" data-tip="'+esc('<b>'+esc(x[0])+'</b>'+fmt(x[1])+' · '+pct+' % del total')+'"><span class="nm">'+esc(x[0])+'</span><span class="vl">'+fmt(x[1])+'<small>'+pct+' %</small></span><span class="tr"><i data-w="'+Math.max(1.5,x[1]/max*100)+'"></i></span></button>';
    }).join('')+(g.length>top.length?'<p class="empty">y '+(g.length-top.length)+' más</p>':''):'<p class="empty">Sin ventas con estos filtros.</p>';
    requestAnimationFrame(function(){requestAnimationFrame(function(){el.querySelectorAll('.tr>i').forEach(function(i){i.style.width=i.dataset.w+'%'})})});
  }

  // Treemap (squarified)
  function squarify(items,x,y,w,h){
    var out=[],rest=items.slice(),total=rest.reduce(function(s,i){return s+i.v},0);
    if(!total||w<=0||h<=0)return out;
    var scale=w*h/total;
    rest=rest.map(function(i){return {d:i,a:i.v*scale}});
    function worst(row,len){var s=0,mx=0,mn=Infinity;row.forEach(function(r){s+=r.a;mx=Math.max(mx,r.a);mn=Math.min(mn,r.a)});return Math.max(len*len*mx/(s*s),(s*s)/(len*len*mn))}
    while(rest.length){
      var len=Math.min(w,h),row=[rest[0]],i=1;
      while(i<rest.length&&worst(row.concat(rest[i]),len)<=worst(row,len)){row.push(rest[i]);i++}
      rest=rest.slice(row.length);
      var s=row.reduce(function(a,r){return a+r.a},0);
      if(w>=h){var cw=s/h,cy=y;row.forEach(function(r){var rh=r.a/cw;out.push({d:r.d,x:x,y:cy,w:cw,h:rh});cy+=rh});x+=cw;w-=cw}
      else{var rh2=s/w,cx=x;row.forEach(function(r){var rw=r.a/rh2;out.push({d:r.d,x:cx,y:y,w:rw,h:rh2});cx+=rw});y+=rh2;h-=rh2}
    }
    return out;
  }
  var tmG='cli',tmEl=document.getElementById('tm'),tiles={};
  document.querySelectorAll('[data-g]').forEach(function(b){b.onclick=function(){tmG=b.dataset.g;document.querySelectorAll('[data-g]').forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false')});treemap()}});
  function treemap(){
    var W=tmEl.clientWidth,H=tmEl.clientHeight;if(!W)return;
    var k=tmG;if(F[k])k=k==='prod'?'cli':'prod';
    document.querySelectorAll('[data-g]').forEach(function(x){x.setAttribute('aria-pressed',x.dataset.g===k?'true':'false')});
    var rows=DATA.rows.filter(function(r){return match(r)&&r[4]>0});
    var tot=rows.reduce(function(s,r){return s+r[4]},0);
    var g=group(rows,IDX[k],4).filter(function(x){return x[1]>0});
    var MAXT=16,items=g.slice(0,MAXT).map(function(x){return {id:x[0],v:x[1],other:false}});
    if(g.length>MAXT){var ov=g.slice(MAXT).reduce(function(s,x){return s+x[1]},0);items.push({id:'Otros ('+(g.length-MAXT)+')',v:ov,other:true})}
    var keep={};
    if(!items.length){Object.keys(tiles).forEach(function(t){tiles[t].remove()});tiles={};tmEl.innerHTML='<p class="empty" style="padding:16px">Sin ventas con estos filtros.</p>';return}
    var emp=tmEl.querySelector('.empty');if(emp)emp.remove();
    var restSet={};g.slice(MAXT).forEach(function(x){restSet[x[0]]=1});
    squarify(items,0,0,W,H).forEach(function(t){
      var it=t.d,slotN=it.other?0:slot(k,it.id);
      var subRows=it.other?rows.filter(function(r){return restSet[r[IDX[k]]]}):rows.filter(function(r){return r[IDX[k]]===it.id});
      var subs=group(subRows,k==='prod'?0:1,4).filter(function(x){return x[1]>0}).map(function(x){return {id:x[0],v:x[1]}});
      squarify(subs,t.x,t.y,t.w,t.h).forEach(function(s){
        var key='s|'+k+'|'+it.id+'|'+s.d.id;keep[key]=1;
        var el=tiles[key];
        if(!el){el=document.createElement('div');el.className='tile sub';el.style.opacity=0;tmEl.appendChild(el);tiles[key]=el;
          el.style.left=s.x+'px';el.style.top=s.y+'px';el.style.width=s.w+'px';el.style.height=s.h+'px';}
        el.className='tile sub c'+slotN;
        el.dataset.k=it.other?'':k;el.dataset.v=it.other?'':it.id;
        el.dataset.tip='<b>'+esc(it.id)+'</b>'+(k==='prod'?'Cliente: ':'Producto: ')+esc(s.d.id)+'<br>'+cop(s.d.v)+' · '+(tot?Math.round(s.d.v/tot*1000)/10:0)+' % del total';
        el.innerHTML=(s.w>70&&s.h>40)?'<span class="sl">'+esc(s.d.id)+'</span>':'';
        requestAnimationFrame(function(){el.style.left=s.x+'px';el.style.top=s.y+'px';el.style.width=s.w+'px';el.style.height=s.h+'px';el.style.opacity=1});
      });
      var tk='t|'+k+'|'+it.id;keep[tk]=1;
      var te=tiles[tk];
      if(!te){te=document.createElement('div');te.className='tile top';te.style.opacity=0;tmEl.appendChild(te);tiles[tk]=te;
        te.style.left=t.x+'px';te.style.top=t.y+'px';te.style.width=t.w+'px';te.style.height=t.h+'px';}
      te.className='tile top tc'+slotN;
      var pct=tot?Math.round(it.v/tot*100):0;
      te.innerHTML=(t.w>64&&t.h>34)?'<span class="tl">'+esc(it.id)+((t.w>90&&t.h>52)?'<span class="tv">'+copS(it.v)+' · '+pct+' %</span>':'')+'</span>':'';
      tmEl.appendChild(te);
      requestAnimationFrame(function(){te.style.left=t.x+'px';te.style.top=t.y+'px';te.style.width=t.w+'px';te.style.height=t.h+'px';te.style.opacity=1});
    });
    Object.keys(tiles).forEach(function(key){if(!keep[key]){var el=tiles[key];delete tiles[key];el.style.opacity=0;setTimeout(function(){el.remove()},320)}});
  }
  tmEl.addEventListener('click',function(e){var t=e.target.closest('.tile.sub');if(t&&t.dataset.k)setF(t.dataset.k,t.dataset.v)});
  var pane=document.getElementById('analisis');
  pane.addEventListener('click',function(e){var b=e.target.closest('.brow');if(b){hideTip();setF(b.dataset.k,b.dataset.v);return}var d=e.target.closest('[data-dk]');if(d){hideTip();setF(d.dataset.dk,d.dataset.dv);return}var q=e.target.closest('[data-pk]');if(q){hideTip();setF(q.dataset.pk,q.dataset.pv)}});
  pane.addEventListener('mousemove',function(e){var t=e.target.closest('[data-tip]');if(t)showTip(e,t.dataset.tip);else hideTip()});
  pane.addEventListener('mouseleave',hideTip);
  var rT;alRedimensionar(function(){clearTimeout(rT);rT=setTimeout(function(){treemap();pareto();aMonths()},120)});

  // ===== Tortas =====
  var CV={c0:'--s0',c1:'--s1',c2:'--s2',c3:'--s3',c4:'--s4',c5:'--s5',c6:'--s6',c7:'--s7',c8:'--s8'};
  function donut(el,k,items){
    var tot=items.reduce(function(s,x){return s+x.v},0);
    var R=60,C=2*Math.PI*R,off=0,gap=items.length>1?1.5:0;
    var segs=items.map(function(x){
      var len=tot?x.v/tot*C:0,d=Math.max(0,len-gap);
      var s='<circle class="seg-c" r="'+R+'" cx="80" cy="80" fill="none" stroke="var('+CV['c'+x.c]+')" stroke-width="'+(F[k]&&F[k]===x.id?30:24)+'" stroke-dasharray="'+d+' '+(C-d)+'" stroke-dashoffset="'+(-off)+'" transform="rotate(-90 80 80)"'+(x.other?'':' data-dk="'+k+'" data-dv="'+esc(x.id)+'"')+' data-tip="'+esc('<b>'+esc(x.id)+'</b>'+cop(x.v)+' · '+(tot?Math.round(x.v/tot*100):0)+' %')+'"><title>'+esc(x.id)+'</title></circle>';
      off+=len;return s;
    }).join('');
    var svg='<svg viewBox="0 0 160 160" role="img" aria-label="Gráfica de torta">'+(items.length?segs:'<circle r="60" cx="80" cy="80" fill="none" stroke="var(--soft)" stroke-width="24"/>')+'<text class="ct" x="80" y="80" text-anchor="middle">'+copS(tot)+'</text><text class="cl" x="80" y="96" text-anchor="middle">total</text></svg>';
    var lg='<div class="lg">'+items.map(function(x){
      var cls=F[k]?(F[k]===x.id?'sel':'dim'):'';
      return '<button type="button" class="'+cls+'"'+(x.other?' disabled':' data-dk="'+k+'" data-dv="'+esc(x.id)+'"')+'><span class="sw c'+x.c+'"></span><span class="nm">'+esc(x.id)+'</span><span class="vl">'+copS(x.v)+'<small>'+(tot?Math.round(x.v/tot*100):0)+' %</small></span></button>';
    }).join('')+'</div>';
    el.innerHTML=items.length?svg+lg:'<p class="empty">Sin ventas con estos filtros.</p>';
  }
  function donuts(){
    var rp=DATA.rows.filter(function(r){return match(r,'prod')&&r[4]>0&&r[1]!==SD});
    var gp=group(rp,1,4),items=[],other=0;
    gp.forEach(function(x){var c=slot('prod',x[0]);if(c)items.push({id:x[0],v:x[1],c:c});else other+=x[1]});
    if(other>0)items.push({id:'Otros',v:other,c:0,other:true});
    donut(document.getElementById('d-prod'),'prod',items);
  }

  // ===== Pareto =====
  var paG='cli',paC='A',paEl=document.getElementById('pa');
  document.getElementById('pa-abc').addEventListener('click',function(e){var b=e.target.closest('[data-pc]');if(b){paC=b.dataset.pc;pareto()}});
  document.querySelectorAll('[data-pg]').forEach(function(b){b.onclick=function(){paG=b.dataset.pg;document.querySelectorAll('[data-pg]').forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false')});pareto()}});
  function pareto(){
    var k=paG,W=paEl.clientWidth,H=paEl.clientHeight;if(!W)return;
    var rows=DATA.rows.filter(function(r){return match(r,k)&&r[4]>0&&r[IDX[k]]!==SD});
    var g=group(rows,IDX[k],4).filter(function(x){return x[1]>0});
    var tot=g.reduce(function(s,x){return s+x[1]},0),n=g.length;
    var noun=k==='cli'?['cliente','clientes']:['producto','productos'];
    if(!n){paEl.innerHTML='<p class="empty">Sin ventas con estos filtros.</p>';document.getElementById('pa-insight').textContent='';document.getElementById('pa-abc').innerHTML='';document.getElementById('pa-list').innerHTML='';return}
    var cum=0,cls={A:[0,0],B:[0,0],C:[0,0]},pts=[];
    g.forEach(function(x){var prev=cum/tot;cum+=x[1];x.cum=cum/tot;x.c=prev<0.8?'A':(prev<0.95?'B':'C');cls[x.c][0]++;cls[x.c][1]+=x[1]});
    var nA=cls.A[0],pA=Math.round(cls.A[1]/tot*100);
    document.getElementById('pa-insight').innerHTML='<b>'+nA+' de '+n+' '+noun[1]+'</b> ('+Math.round(nA/n*100)+' %) hacen el <b>'+pA+' % de la venta</b>.';
    if(!cls[paC][0])paC='A';
    document.getElementById('pa-abc').innerHTML=[['A','ka'],['B','kb'],['C','kc']].map(function(c){var v=cls[c[0]];return '<button type="button" data-pc="'+c[0]+'" aria-pressed="'+(paC===c[0])+'"'+(v[0]?'':' disabled')+'><i class="'+c[1]+'">'+c[0]+'</i>'+v[0]+' '+(v[0]===1?noun[0]:noun[1])+' · '+copS(v[1])+' ('+Math.round(v[1]/tot*100)+' %)</button>'}).join('');
    var DESC={A:'hacen el primer 80 % de la venta',B:'llevan del 80 % al 95 %',C:'son el último 5 %'};
    var lst=g.map(function(x,i){x.rk=i+1;return x}).filter(function(x){return x.c===paC});
    document.getElementById('pa-list').innerHTML='<h3>Clase '+paC+': '+lst.length+' '+(lst.length===1?noun[0]:noun[1])+' <span>'+DESC[paC]+' · toca uno para filtrar</span></h3><div class="pl">'+lst.map(function(x){
      return '<button type="button" class="'+(F[k]===x[0]?'sel':'')+'" data-pk="'+k+'" data-pv="'+esc(x[0])+'"><span class="rk">'+x.rk+'</span><span class="nm" title="'+esc(x[0])+'">'+esc(x[0])+'</span><span class="vl">'+copS(x[1])+'<small>'+(x[1]/tot*100).toFixed(1).replace('.',',')+' % · acum. '+Math.round(x.cum*100)+' %</small></span></button>';
    }).join('')+'</div>';
    var ml=52,mr=40,mt=12,mb=26,pw=W-ml-mr,ph=H-mt-mb,max=g[0][1],bw=pw/n,gapb=bw>6?2:(bw>3?1:0);
    var y=function(v){return mt+ph-(v/max)*ph},yc=function(p){return mt+ph-p*ph};
    var s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Gráfica de Pareto">';
    [0,0.5,1].forEach(function(t){s+='<line class="grid" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+y(max*t)+'" y2="'+y(max*t)+'"/><text class="ax" x="'+(ml-6)+'" y="'+(y(max*t)+4)+'" text-anchor="end">'+copS(max*t)+'</text>'});
    [0.5,0.8,1].forEach(function(p){s+='<text class="ax" x="'+(W-mr+6)+'" y="'+(yc(p)+4)+'">'+Math.round(p*100)+' %</text>'});
    s+='<line class="ref" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+yc(0.8)+'" y2="'+yc(0.8)+'"/>';
    var col={A:'var(--s1)',B:'var(--pb)',C:'var(--s0)'};
    g.forEach(function(x,i){
      var bx=ml+i*bw,bh=Math.max(1,ph-(y(x[1])-mt)),r=Math.min(3,(bw-gapb)/2);
      var tipH=esc('<b>'+esc(x[0])+'</b>'+cop(x[1])+' · '+(x[1]/tot*100).toFixed(1).replace('.',',')+' %<br>Acumulado: '+Math.round(x.cum*100)+' % · Clase '+x.c);
      var sl=F[k]===x[0];
      s+='<g><rect class="hit" x="'+bx+'" y="'+mt+'" width="'+bw+'" height="'+ph+'" data-pk="'+k+'" data-pv="'+esc(x[0])+'" data-tip="'+tipH+'"/><rect class="pbar" pointer-events="none" x="'+(bx+gapb/2)+'" y="'+y(x[1])+'" width="'+Math.max(0.5,bw-gapb)+'" height="'+bh+'" rx="'+r+'" fill="'+(sl?'var(--red)':col[x.c])+'"/></g>';
      pts.push((bx+bw/2).toFixed(1)+','+yc(x.cum).toFixed(1));
    });
    s+='<polyline class="cum" points="'+ml+','+yc(0)+' '+pts.join(' ')+'"/>';
    var a=g[nA-1],ax=ml+(nA-0.5)*bw;
    s+='<circle class="dot" cx="'+ax+'" cy="'+yc(a.cum)+'" r="5"/><text class="lab" x="'+Math.min(ax+8,W-mr-60)+'" y="'+(yc(a.cum)+18)+'">'+Math.round(a.cum*100)+' % con '+nA+'</text>';
    s+='<line class="grid" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+(mt+ph)+'" y2="'+(mt+ph)+'"/><text class="ax" x="'+ml+'" y="'+(H-6)+'">Mayor venta</text><text class="ax" x="'+(W-mr)+'" y="'+(H-6)+'" text-anchor="end">Menor venta →</text></svg>';
    paEl.innerHTML=s;
  }
  function aMonths(){
    var fe={},fc={};DATA.rows.forEach(function(r){if(match(r,'mes')){var o=r[3]?fc:fe;o[r[7]]=(o[r[7]]||0)+r[4]}});
    mmChart(document.getElementById('a-mm'),document.getElementById('a-lgd'),fe,fc,{proj:true,click:true,sel:F.mes});
  }
  function render(){
    Object.keys(F).forEach(function(k){sel[k].classList.toggle('on',!!F[k])});
    var rows=DATA.rows.filter(function(r){return match(r)});
    var allTot=DATA.rows.reduce(function(s,r){return s+r[4]},0);
    var tot=rows.reduce(function(s,r){return s+r[4]},0);
    var units=rows.reduce(function(s,r){return s+r[6]},0);
    var clis={},prods={};rows.forEach(function(r){if(r[4]>0){clis[r[0]]=1;if(r[1]!==SD)prods[r[1]]=1}});
    var nc=Object.keys(clis).length,np=Object.keys(prods).length;
    var act=Object.keys(F).filter(function(k){return F[k]});
    document.getElementById('f-clear').hidden=!act.length;
    document.getElementById('kpis').innerHTML=[
      ['main','Ventas netas sin IVA',cop(tot),act.length?(allTot?(Math.round(tot/allTot*1000)/10).toLocaleString('es-CO'):0)+' % de '+ALL_S+' · '+CO_LBL[CO]:PERIODO+' · '+CO_LBL[CO]],
      ['','Unidades vendidas',num(units),units?'Precio promedio '+copS(tot/units):'—'],
      ['','Clientes que compraron',num(nc),nc?'Promedio '+copS(tot/nc)+' c/u':'—'],
      ['','Productos vendidos',num(np),'referencias distintas']
    ].map(function(k){return '<div class="kpi '+k[0]+'"><div class="l">'+k[1]+'</div><div class="n">'+k[2]+'</div><div class="s">'+k[3]+'</div></div>'}).join('');
    document.getElementById('f-summary').innerHTML=act.length?'Viendo: '+act.map(function(k){return LABEL[k]+' <b>'+esc(F[k])+'</b>'+(k==='mes'&&PARTIAL&&F[k]===MN(LAST)?' (al '+DAYS+')':'')}).join(' · '):'Viendo todas las ventas de '+ALL_L+'.';
    bars(document.getElementById('b-prod'),'prod',4,8,copS);
    bars(document.getElementById('b-uni'),'prod',6,8,function(v){return num(v)+' und'});
    bars(document.getElementById('b-cli'),'cli',4,8,copS);
    fichas();aMonths();treemap();donuts();pareto();
  }

  // ===== Fichas: al elegir un cliente o un producto =====
  // Cliente: cuánto compró, qué compra (de mayor a menor) y qué no compra de lo que sí compran otros.
  // Producto: quién lo compra (de mayor a menor) y qué clientes activos no lo compran.
  // Ambas respetan el mes elegido y la empresa; tocar una fila filtra por ella.
  function lista(items,k,fmtV,vacio){
    if(!items.length)return '<p class="empty">'+vacio+'</p>';
    return '<div class="pl fl">'+items.map(function(x,i){
      return '<button type="button" data-pk="'+k+'" data-pv="'+esc(x.n)+'"'+(F[k]===x.n?' class="sel"':'')+'><span class="rk">'+(i+1)+'</span><span class="nm" title="'+esc(x.n)+'">'+esc(x.n)+'</span><span class="vl">'+fmtV(x)+'</span></button>';
    }).join('')+'</div>';
  }
  function sumar(rows,i){var g={};rows.forEach(function(r){var o=g[r[i]]||(g[r[i]]={n:r[i],v:0,q:0});o.v+=r[4];o.q+=r[6]});return Object.keys(g).map(function(k){return g[k]}).filter(function(x){return x.v>0&&x.n!==SD}).sort(function(a,b){return b.v-a.v})}
  function fichas(){
    var el=document.getElementById('fichas');
    if(!F.cli&&!F.prod){el.hidden=true;el.innerHTML='';return}
    var base=DATA.rows.filter(function(r){return !F.mes||r[2]===F.mes});
    var cuando=F.mes?' en '+esc(F.mes.toLowerCase()):' de '+ALL_L;
    var vq=function(x){return copS(x.v)+'<small>'+num(x.q)+' und</small>'};
    var html='';
    if(F.cli){
      var rc=base.filter(function(r){return r[0]===F.cli});
      var tot=rc.reduce(function(s,r){return s+r[4]},0);
      var meses={};rc.forEach(function(r){if(r[4]>0)meses[r[7]]=1});var ms=Object.keys(meses).map(Number).sort(function(a,b){return a-b});
      var compra=sumar(rc,1),tiene={};compra.forEach(function(x){tiene[x.n]=1});
      var noCompra=sumar(base,1).filter(function(x){return !tiene[x.n]});
      html+='<section class="card fi-card"><div class="fi-head"><span class="tag t-blue">Ficha del cliente</span><h2 class="ch">'+esc(F.cli)+'</h2>'+
        '<p class="muted sm">Compró <b class="fi-n">'+cop(tot)+'</b>'+cuando+(ms.length?' · en '+ms.length+(ms.length===1?' mes':' meses')+' · última compra en '+MN(ms[ms.length-1]).toLowerCase():'')+' · '+compra.length+(compra.length===1?' producto distinto':' productos distintos')+'</p></div>'+
        '<div class="grid2"><div><h3>Lo que más compra</h3><p class="muted sm">De mayor a menor venta · toca uno para ver ese producto</p>'+lista(compra,'prod',function(x){return copS(x.v)+'<small>'+num(x.q)+' und · '+(tot?Math.round(x.v/tot*100):0)+' %</small>'},'No tiene compras con estos filtros.')+'</div>'+
        '<div><h3>Lo que no ha comprado</h3><p class="muted sm">'+noCompra.length+' productos que otros clientes sí compran'+cuando+', ordenados por lo que más se vende</p>'+lista(noCompra,'prod',function(x){return copS(x.v)+'<small>venta total</small>'},'Ha comprado todo lo que se vende.')+'</div></div></section>';
    }
    if(F.prod){
      var rp=base.filter(function(r){return r[1]===F.prod});
      var totp=rp.reduce(function(s,r){return s+r[4]},0),uni=rp.reduce(function(s,r){return s+r[6]},0);
      var quien=sumar(rp,0),lo={};quien.forEach(function(x){lo[x.n]=1});
      var noLo=sumar(base,0).filter(function(x){return !lo[x.n]});
      html+='<section class="card fi-card"><div class="fi-head"><span class="tag t-blue">Ficha del producto</span><h2 class="ch">'+esc(F.prod)+'</h2>'+
        '<p class="muted sm">Se vendieron <b class="fi-n">'+cop(totp)+'</b>'+cuando+' · '+num(uni)+' und · a '+quien.length+(quien.length===1?' cliente':' clientes')+'</p></div>'+
        '<div class="grid2"><div><h3>Quién lo compra más</h3><p class="muted sm">De mayor a menor · toca uno para ver ese cliente</p>'+lista(quien,'cli',function(x){return copS(x.v)+'<small>'+num(x.q)+' und · '+(totp?Math.round(x.v/totp*100):0)+' %</small>'},'Nadie lo compró con estos filtros.')+'</div>'+
        '<div><h3>Clientes que no lo compran</h3><p class="muted sm">'+noLo.length+' clientes que compraron otras cosas'+cuando+', ordenados por lo que compran</p>'+lista(noLo,'cli',function(x){return copS(x.v)+'<small>compras totales</small>'},'Todos los clientes lo compraron.')+'</div></div></section>';
    }
    el.innerHTML=html;el.hidden=false;
  }
  function loadSet(){
    derive();
    var keepF={};Object.keys(F).forEach(function(k){keepF[k]=F[k]});
    DATA={rows:ALL.filter(function(r){return CO==='all'||(CO==='fe'?r[3]===0:r[3]===1)})};
    ranks();fillSelects();
    // conserva el mes; producto y cliente solo si existen en la empresa elegida
    Object.keys(F).forEach(function(k){F[k]=keepF[k]&&DATA.rows.some(function(r){return r[IDX[k]]===keepF[k]})?keepF[k]:'';sel[k].value=F[k]});
    Object.keys(tiles).forEach(function(t){tiles[t].remove()});tiles={};tmEl.innerHTML='';
    document.getElementById('a-tags').innerHTML='<span class="tag t-blue">'+PERIODO+'</span> <span class="tag t-blue">'+CO_LBL[CO]+'</span>';
    document.getElementById('a-note').textContent=creditNote();
    render();
  }

  // ===== Resumen en formato tablero (17/12/2026) =====
  // Periodo: un mes (por defecto el último, el mes en curso) o un año. La gráfica se ve en barras o curvas.
  // Azul = Feisen, rojo = FC; rojo también en "Requiere atención".
  function q(id){return document.getElementById(id)}
  // Millones con separador de miles ($6.120,8 M); menos de un millón como en el resto del tablero
  function mM(v){return Math.abs(v)>=1e6?(v<0?'-':'')+'$'+(Math.abs(v)/1e6).toLocaleString('es-CO',{maximumFractionDigits:1})+' M':copS(v)}
  var RZ={tipo:'m',m:null,y:null,elegido:false,vista:store.get('ventas-rz-vista')==='curvas'?'curvas':'barras',todos:false,g:null};
  var rz={fe:{},fc:{},nc:{},cli:{}};
  function pct(a,b){return b?((a/b-1)*100):0}
  function pc1(v){return (v>=0?'+':'−')+Math.abs(v).toLocaleString('es-CO',{maximumFractionDigits:1})+' %'}
  function delta(v){return '<span class="'+(v>=0?'up':'down')+'">'+(v>=0?'▲ ':'▼ ')+Math.abs(v).toLocaleString('es-CO',{maximumFractionDigits:0})+' %</span>'}
  function T(m){return (rz.fe[m]||0)+(rz.fc[m]||0)}
  function finMes(m){return new Date(yOf(m),moOf(m)+1,0).getDate()}
  function rzDatos(){
    var fe={},fc={},cli={},nc={};
    R.forEach(function(r){if(!inCo(r))return;var o=r[0]?fc:fe;o[r[3]]=(o[r[3]]||0)+r[4];var x=cli[r[1]]||(cli[r[1]]={});x[r[3]]=(x[r[3]]||0)+r[4]});
    Object.keys(cli).forEach(function(c){Object.keys(cli[c]).forEach(function(m){if(cli[c][m]>0)nc[m]=(nc[m]||0)+1})});
    rz={fe:fe,fc:fc,nc:nc,cli:cli};
  }
  function anos(){var a={};MONTHS.forEach(function(m){a[yOf(m)]=1});return Object.keys(a).map(Number).sort(function(x,y){return x-y})}
  function ctxMes(S){
    var prev=MONTHS.filter(function(m){return m<S}).slice(-6),avg=0;
    prev.forEach(function(m){avg+=T(m)});avg=prev.length?avg/prev.length:0;
    var parcial=PARTIAL&&S===LAST,md=finMes(S);
    return {S:S,prev:prev,js:prev.slice(-3),avg:avg,parcial:parcial,fac:parcial?FAC:1,dias:parcial?DAYS:md,md:md};
  }
  function spark(vals){
    if(vals.length<2)return '';
    var W=200,H=34,mn=Math.min.apply(null,vals),mx=Math.max.apply(null,vals),k=mx-mn||1;
    var p=vals.map(function(v,i){return (i*W/(vals.length-1)).toFixed(1)+','+(H-3-(H-6)*(v-mn)/k).toFixed(1)});
    return '<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,'+H+' '+p.join(' ')+' '+W+','+H+'" fill="#EEF3FA"/><polyline points="'+p.join(' ')+'" fill="none" stroke="#064794" stroke-width="1.4" vector-effect="non-scaling-stroke"/></svg>';
  }
  function kpi(l,n,s,sp){return '<div class="rz-kpi"><div class="l">'+l+'</div><div class="n">'+n+'</div><div class="s">'+s+'</div>'+sp+'</div>'}
  function reparto(ms){
    if(CO!=='all')return '';var f=0,c=0;ms.forEach(function(m){f+=rz.fe[m]||0;c+=rz.fc[m]||0});var t=f+c;
    return t>0?'Feisen '+Math.round(f/t*100)+' % · FC '+Math.round(c/t*100)+' %':'';
  }
  function lista(el,arr,val,vacio){
    var t=arr.reduce(function(s,r){return s+val(r)},0);
    el.innerHTML=arr.length?'<div class="tot"><span>'+arr.length+' cliente'+(arr.length===1?'':'s')+'</span><span>'+mM(t)+'</span></div>'+arr.map(function(r){return '<div><span title="'+esc(r.c)+'">'+esc(r.c)+'</span><span>'+mM(val(r))+'</span></div>'}).join(''):'<span class="vacio">'+vacio+'</span>';
  }


  function rRender(){
    rzDatos();
    if(!RZ.elegido||MONTHS.indexOf(RZ.m)<0)RZ.m=LAST;
    if(RZ.tipo==='y'&&anos().indexOf(RZ.y)<0)RZ.tipo='m';
    // Selector de periodo: años y meses con ventas
    var per=q('rz-per');
    per.innerHTML='<optgroup label="Mes">'+MONTHS.slice().reverse().map(function(m){return '<option value="m:'+m+'">'+NOM[moOf(m)]+' '+yOf(m)+(m===LAST&&PARTIAL?' (en curso)':'')+'</option>'}).join('')+'</optgroup><optgroup label="Año">'+anos().reverse().map(function(y){return '<option value="y:'+y+'">Todo '+y+'</option>'}).join('')+'</optgroup>';
    per.value=RZ.tipo==='y'?'y:'+RZ.y:'m:'+RZ.m;
    if(RZ.tipo==='y')rzAno();else rzMes();
    q('r-note').textContent=creditNote();
    rzChart();
  }

  function rzMes(){
    var c=ctxMes(RZ.m),S=c.S,v=T(S),proj=v*c.fac,vp=c.avg?pct(proj,c.avg):null,mn=NOM[moOf(S)].toLowerCase();
    var doce=MONTHS.filter(function(m){return m<=S}).slice(-12);
    var ncP=0;c.prev.forEach(function(m){ncP+=rz.nc[m]||0});ncP=c.prev.length?Math.round(ncP/c.prev.length):0;
    var delAno=MONTHS.filter(function(m){return yOf(m)===yOf(S)&&m<=S}),acum=0,acc=[];delAno.forEach(function(m){acum+=T(m);acc.push(acum)});
    var pS=rngS(c.prev);
    q('rz-eye').textContent=NOM[moOf(S)]+' '+yOf(S)+(c.parcial?' · al día '+c.dias+' de '+c.md:' · mes completo')+' · '+CO_LBL[CO];
    q('rz-kpis').innerHTML=[
      kpi('Vendido en '+mn,mM(v),c.parcial?'al '+c.dias+' · '+Math.round(c.dias/c.md*100)+' % del mes corrido':'mes completo',spark(doce.map(T))),
      c.parcial?kpi('Proyección al cierre',mM(proj),vp==null?'Sin meses anteriores':delta(vp)+' vs. promedio '+pS,spark(doce.map(function(m){return m===S?proj:T(m)})))
               :kpi('Frente al promedio',vp==null?'—':'<span class="'+(vp>=0?'up':'down')+'">'+pc1(vp)+'</span>',c.prev.length?'promedio '+pS+' '+mM(c.avg):'Sin meses anteriores',spark(doce.map(T))),
      kpi('Clientes con compra',num(rz.nc[S]||0),(c.parcial?'mes en curso · ':'')+(ncP?'promedio '+ncP+' al mes':''),spark(doce.map(function(m){return rz.nc[m]||0}))),
      kpi('Acumulado '+yOf(S),mM(acum),reparto(delAno)||(delAno.length+' mes'+(delAno.length===1?'':'es')),spark(acc))
    ].join('');
    RZ.g={cols:doce,sel:S,avg:c.avg,avgL:pS};
    q('rz-graf-h').textContent='Venta por mes';
    q('rz-graf-p').textContent='Últimos '+doce.length+' meses hasta '+mn+'. Toca un mes para verlo.'+(c.parcial?' '+NOM[moOf(S)]+' va al '+c.dias+'; lo punteado es la proyección al '+c.md+' con el mismo ritmo.':'');
    // Clientes del mes
    var filas=Object.keys(rz.cli).map(function(k){var x=rz.cli[k],a=0,j=0;c.prev.forEach(function(m){a+=x[m]||0});c.js.forEach(function(m){j+=x[m]||0});return {c:k,o:x[S]||0,a:c.prev.length?a/c.prev.length:0,j:j}});
    var activos=filas.filter(function(r){return r.o>0}).sort(function(a,b){return b.o-a.o});
    var maxO=activos.length?activos[0].o:1,lst=RZ.todos?activos:activos.slice(0,10),fcCls=CO==='fc'?' fc':'';
    q('rz-cli-h').textContent='Clientes de '+mn;
    q('rz-cli-p').textContent='Lo que lleva cada cliente en '+mn+' frente a su promedio mensual de '+pS+(c.parcial?' (sin proyectar)':'')+'.';
    q('rz-tbl').querySelector('thead').innerHTML='<tr><th>Cliente</th><th>'+NOM[moOf(S)]+(c.parcial?' al '+c.dias:'')+'</th><th class="r">Prom. '+pS+'</th><th class="r">Variación</th></tr>';
    q('rz-tbl').querySelector('tbody').innerHTML=lst.length?lst.map(function(r){
      var vr=!(r.a>0)?'<span class="up">Nuevo</span>':'<span class="'+(r.o>=r.a?'up':'down')+'">'+pc1(pct(r.o,r.a))+'</span>';
      return '<tr><td class="c" title="'+esc(r.c)+'">'+esc(r.c)+'</td><td><span class="mini'+fcCls+'"><i style="width:'+Math.max(2,r.o/maxO*100)+'%"></i></span>'+mM(r.o)+'</td><td class="r muted">'+(r.a?mM(r.a):'—')+'</td><td class="r">'+vr+'</td></tr>'}).join(''):'<tr><td colspan="4" class="muted">Aún no hay ventas en '+mn+'.</td></tr>';
    q('rz-mas').hidden=activos.length<=10;
    q('rz-mas').textContent=RZ.todos?'Ver solo los 10 principales':'Ver los '+activos.length+' clientes';
    // Requiere atención
    var sJS=rngS(c.js);
    q('rz-atn-p').textContent='Clientes para llamar o revisar en '+mn+'.';
    q('rz-lost-h').textContent='Dejaron de comprar';
    q('rz-lost-p').textContent='Compraron en '+sJS+(c.parcial?' y aún nada en ':' y nada en ')+mn+'. Lo que compraron en '+sJS+'.';
    lista(q('rz-lost'),filas.filter(function(r){return r.j>0&&!(r.o>0)}).sort(function(a,b){return b.j-a.j}),function(r){return r.j},'Todos los clientes de '+sJS+' ya compraron en '+mn+'.');
    var baja=filas.filter(function(r){return r.a>0&&r.o>0&&r.o*c.fac<r.a*0.5}).sort(function(a,b){return (b.a-b.o*c.fac)-(a.a-a.o*c.fac)});
    q('rz-baja-h').textContent='Compran menos de la mitad';
    q('rz-baja-p').textContent=(c.parcial?'Proyectado a fin de mes, ':'En '+mn+', ')+'menos del 50 % de su promedio. Promedio mensual de '+pS+'.';
    lista(q('rz-baja'),baja,function(r){return r.a},'Ningún cliente va por debajo de la mitad de su promedio.');
    q('rz-new-h').textContent='Clientes nuevos';
    q('rz-new-p').textContent='Compraron en '+mn+' y no de '+pS+'. Lo que llevan en '+mn+'.';
    lista(q('rz-new'),filas.filter(function(r){return !(r.a>0)&&r.o>0}).sort(function(a,b){return b.o-a.o}),function(r){return r.o},'No hay clientes nuevos en '+mn+'.');
  }

  function rzAno(){
    var Y=RZ.y,ms=MONTHS.filter(function(m){return yOf(m)===Y}),tot=0;ms.forEach(function(m){tot+=T(m)});
    var comp=ms.filter(function(m){return !(PARTIAL&&m===LAST)}),avg=0,best=null;comp.forEach(function(m){avg+=T(m);if(best==null||T(m)>T(best))best=m});avg=comp.length?avg/comp.length:0;
    var filas=Object.keys(rz.cli).map(function(k){var x=rz.cli[k],t=0,n=0;ms.forEach(function(m){t+=x[m]||0;if((x[m]||0)>0)n++});return {c:k,t:t,n:n}}).filter(function(r){return r.t>0}).sort(function(a,b){return b.t-a.t});
    var ncM=0;comp.forEach(function(m){ncM+=rz.nc[m]||0});ncM=comp.length?Math.round(ncM/comp.length):0;
    var acc=[],s=0;ms.forEach(function(m){s+=T(m);acc.push(s)});
    q('rz-eye').textContent='Año '+Y+' · '+rngL(ms).replace(' a ',' a ')+(PARTIAL&&ms.indexOf(LAST)>-1?' · '+NOM[moOf(LAST)].toLowerCase()+' al '+DAYS:'')+' · '+CO_LBL[CO];
    q('rz-kpis').innerHTML=[
      kpi('Vendido en '+Y,mM(tot),ms.length+' mes'+(ms.length===1?'':'es')+' con ventas · '+rngS(ms),spark(acc)),
      kpi('Promedio mensual',avg?mM(avg):'—',best!=null?'Mejor mes: '+NOM[moOf(best)].toLowerCase()+' '+mM(T(best)):'',spark(ms.map(T))),
      kpi('Clientes con compra',num(filas.length),ncM?'promedio '+ncM+' al mes':'',spark(ms.map(function(m){return rz.nc[m]||0}))),
      kpi('Venta por cliente',filas.length?mM(tot/filas.length):'—',reparto(ms)||'en el año','')
    ].join('');
    RZ.g={cols:ms,sel:null,avg:avg,avgL:'mensual '+Y};
    q('rz-graf-h').textContent='Venta por mes · '+Y;
    q('rz-graf-p').textContent='Toca un mes para verlo en detalle.'+(PARTIAL&&ms.indexOf(LAST)>-1?' '+NOM[moOf(LAST)]+' va al '+DAYS+'; lo punteado es la proyección.':'');
    var maxT=filas.length?filas[0].t:1,lst=RZ.todos?filas:filas.slice(0,10),fcCls=CO==='fc'?' fc':'';
    q('rz-cli-h').textContent='Clientes de '+Y;
    q('rz-cli-p').textContent='Lo comprado en el año y en cuántos meses compró cada cliente.';
    q('rz-tbl').querySelector('thead').innerHTML='<tr><th>Cliente</th><th>Total '+Y+'</th><th class="r">Meses con compra</th><th class="r">% del total</th></tr>';
    q('rz-tbl').querySelector('tbody').innerHTML=lst.map(function(r){return '<tr><td class="c" title="'+esc(r.c)+'">'+esc(r.c)+'</td><td><span class="mini'+fcCls+'"><i style="width:'+Math.max(2,r.t/maxT*100)+'%"></i></span>'+mM(r.t)+'</td><td class="r muted">'+r.n+' de '+ms.length+'</td><td class="r">'+(tot?(r.t/tot*100).toLocaleString('es-CO',{maximumFractionDigits:1})+' %':'—')+'</td></tr>'}).join('');
    q('rz-mas').hidden=filas.length<=10;
    q('rz-mas').textContent=RZ.todos?'Ver solo los 10 principales':'Ver los '+filas.length+' clientes';
    // Atención: respecto al último mes del año
    var c=ctxMes(ms[ms.length-1]),mn=NOM[moOf(c.S)].toLowerCase(),sJS=rngS(c.js),pS=rngS(c.prev);
    var f2=Object.keys(rz.cli).map(function(k){var x=rz.cli[k],a=0,j=0;c.prev.forEach(function(m){a+=x[m]||0});c.js.forEach(function(m){j+=x[m]||0});return {c:k,o:x[c.S]||0,a:c.prev.length?a/c.prev.length:0,j:j}});
    q('rz-atn-p').textContent='Según el último mes del año ('+mn+').';
    q('rz-lost-h').textContent='Dejaron de comprar';
    q('rz-lost-p').textContent='Compraron en '+sJS+(c.parcial?' y aún nada en ':' y nada en ')+mn+'.';
    lista(q('rz-lost'),f2.filter(function(r){return r.j>0&&!(r.o>0)}).sort(function(a,b){return b.j-a.j}),function(r){return r.j},'Todos ya compraron en '+mn+'.');
    q('rz-baja-h').textContent='Compran menos de la mitad';
    q('rz-baja-p').textContent='En '+mn+(c.parcial?' (proyectado)':'')+', menos del 50 % de su promedio de '+pS+'.';
    lista(q('rz-baja'),f2.filter(function(r){return r.a>0&&r.o>0&&r.o*c.fac<r.a*0.5}).sort(function(a,b){return (b.a-b.o*c.fac)-(a.a-a.o*c.fac)}),function(r){return r.a},'Ninguno va por debajo de la mitad.');
    q('rz-new-h').textContent='Clientes nuevos';
    q('rz-new-p').textContent='Compraron en '+mn+' y no de '+pS+'.';
    lista(q('rz-new'),f2.filter(function(r){return !(r.a>0)&&r.o>0}).sort(function(a,b){return b.o-a.o}),function(r){return r.o},'No hay clientes nuevos en '+mn+'.');
  }

  // Curva suave que pasa por los puntos (sin pasarse de los valores de los extremos)
  function curva(pts){
    if(pts.length<2)return '';var d='M'+pts[0][0]+','+pts[0][1];
    for(var i=0;i<pts.length-1;i++){var p0=pts[i-1]||pts[i],p1=pts[i],p2=pts[i+1],p3=pts[i+2]||p2,t=0.18;
      d+=' C'+(p1[0]+(p2[0]-p0[0])*t)+','+(p1[1]+(p2[1]-p0[1])*t)+' '+(p2[0]-(p3[0]-p1[0])*t)+','+(p2[1]-(p3[1]-p1[1])*t)+' '+p2[0]+','+p2[1]}
    return d;
  }
  function rzChart(){
    var el=q('rz-graf'),g=RZ.g;if(!g||!el)return;var W=el.clientWidth,H=el.clientHeight;if(!W)return;
    var cols=g.cols,both=CO==='all',pm=PARTIAL&&cols.indexOf(LAST)>-1?LAST:null,pr=pm?T(pm)*FAC:0;
    // Escala con cifras redondas (100, 200, 250, 500… millones)
    var tope=Math.max.apply(null,cols.map(T).concat([pr,g.avg,1]))*1.1,e=Math.pow(10,Math.floor(Math.log10(tope/4))),paso=[1,2,2.5,5,10].map(function(k){return k*e}).find(function(k){return tope/k<=5}),max=Math.ceil(tope/paso)*paso,base=0;
    // En curvas el eje no arranca en cero, para que se note más el movimiento
    if(RZ.vista==='curvas'){var vs=[];cols.forEach(function(c){if(c===pm)return;vs.push(T(c));if(both){vs.push(rz.fe[c]||0,rz.fc[c]||0)}});var mnV=Math.min.apply(null,vs.length?vs:[0]);base=Math.max(0,Math.floor(mnV*0.85/paso)*paso)}
    var ml=58,mr=18,mt=26,mb=32,pw=W-ml-mr,ph=H-mt-mb,step=pw/Math.max(cols.length,1);
    var y=function(v){return mt+ph-Math.max(0,v-base)/(max-base)*ph},cx=function(i){return ml+step*i+step/2};
    var cF=CO==='fc'?'var(--red)':'var(--blue)',s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Venta por mes">';
    for(var v0=base;v0<=max+1;v0+=paso)(function(v){s+='<line class="gl" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text class="ax" x="'+(ml-8)+'" y="'+(y(v)+4)+'" text-anchor="end">'+(v>=1e6?'$'+(v/1e6).toLocaleString('es-CO',{maximumFractionDigits:1})+' M':mM(v))+'</text>'})(v0);
    if(g.sel){var iS=cols.indexOf(g.sel);if(iS>-1)s+='<rect x="'+(ml+step*iS+2)+'" y="'+(mt-14)+'" width="'+(step-4)+'" height="'+(ph+14)+'" rx="6" fill="#F3F6FA"/>'}
    if(g.avg)s+='<line class="avg" x1="'+ml+'" x2="'+(W-mr)+'" y1="'+y(g.avg)+'" y2="'+y(g.avg)+'"/>';
    var corto=step<58,lab=function(v){return corto?Math.round(v/1e6)+'':mM(v)};
    if(RZ.vista==='barras'){
      var bw=Math.min(54,step*.58);
      cols.forEach(function(c,i){
        var x=cx(i)-bw/2,dim='',fe=Math.max(0,rz.fe[c]||0),fc=Math.max(0,rz.fc[c]||0),t=T(c);
        s+='<g'+dim+'>';
        if(c===pm)s+='<rect x="'+x+'" y="'+y(pr)+'" width="'+bw+'" height="'+Math.max(0,y(t)-y(pr))+'" fill="none" stroke="var(--muted)" stroke-dasharray="3 3" rx="3"/><text class="vl p" x="'+cx(i)+'" y="'+(y(pr)-7)+'" text-anchor="middle">'+lab(pr)+(corto?'':' proy.')+'</text>';
        if(both){s+='<rect x="'+x+'" y="'+y(fe)+'" width="'+bw+'" height="'+(y(0)-y(fe))+'" fill="var(--blue)"/><rect x="'+x+'" y="'+y(fe+fc)+'" width="'+bw+'" height="'+(y(fe)-y(fe+fc))+'" fill="var(--red)"/>'}
        else s+='<rect x="'+x+'" y="'+y(t)+'" width="'+bw+'" height="'+(y(0)-y(t))+'" fill="'+cF+'"/>';
        if(c!==pm)s+='<text class="vl" x="'+cx(i)+'" y="'+(y(t)-7)+'" text-anchor="middle">'+lab(t)+'</text>';
        else s+='<text class="vl" x="'+cx(i)+'" y="'+(y(t)+14)+'" text-anchor="middle" fill="#fff" style="fill:#fff">'+lab(t)+'</text>';
        s+='</g>';
      });
    }else{
      var series=both?[['fe','var(--blue)',1.6],['fc','var(--red)',1.6],['t','var(--fg)',2.2]]:[[CO,cF,2.2]];
      series.forEach(function(se){
        var val=function(c){return se[0]==='t'||se[0]===CO?T(c):(rz[se[0]][c]||0)},hasta=pm?cols.length-1:cols.length;
        var pts=cols.slice(0,hasta).map(function(c,i){return [cx(i),y(val(c))]});
        s+='<path d="'+curva(pts)+'" fill="none" stroke="'+se[1]+'" stroke-width="'+se[2]+'" stroke-linejoin="round" stroke-linecap="round"/>';
        if(pm&&pts.length){var i=cols.length-1,vp=val(pm)*FAC;s+='<line x1="'+pts[pts.length-1][0]+'" y1="'+pts[pts.length-1][1]+'" x2="'+cx(i)+'" y2="'+y(vp)+'" stroke="'+se[1]+'" stroke-width="'+se[2]+'" stroke-dasharray="4 4"/><circle cx="'+cx(i)+'" cy="'+y(vp)+'" r="3.5" fill="#fff" stroke="'+se[1]+'" stroke-width="1.5" stroke-dasharray="2 2"/>'}
        cols.slice(0,hasta).forEach(function(c,i){var on=g.sel===c;s+='<circle cx="'+cx(i)+'" cy="'+y(val(c))+'" r="'+(on?5:3.2)+'" fill="'+(on?se[1]:'#fff')+'" stroke="'+se[1]+'" stroke-width="1.5"/>'});
      });
      cols.forEach(function(c,i){var t=c===pm?pr:T(c);s+='<text class="vl'+(c===pm?' p':'')+'" x="'+cx(i)+'" y="'+(y(t)-11)+'" text-anchor="middle">'+lab(t)+(c===pm&&!corto?' proy.':'')+'</text>'});
    }
    cols.forEach(function(c,i){
      var on=g.sel===c,t=T(c);
      s+='<text class="ml'+(on?' on':'')+'" x="'+cx(i)+'" y="'+(H-10)+'" text-anchor="middle">'+MS(c)+(c===pm&&!corto?' · al '+DAYS:'')+'</text>';
      var tip='<b>'+NOM[moOf(c)]+' '+yOf(c)+(c===pm?' (al '+DAYS+')':'')+'</b>'+(both?'Feisen '+mM(rz.fe[c]||0)+'<br>FC '+mM(rz.fc[c]||0)+'<br>':'')+'Total '+mM(t)+(c===pm?'<br>Proyectado al '+finMes(c)+': '+mM(pr):'')+(g.avg?'<br>'+(t*(c===pm?FAC:1)>=g.avg?'▲ ':'▼ ')+Math.abs(Math.round(pct(t*(c===pm?FAC:1),g.avg)))+' % vs. promedio':'');
      s+='<rect class="hit" data-m="'+c+'" data-tip="'+esc(tip)+'" x="'+(ml+step*i)+'" y="'+mt+'" width="'+step+'" height="'+(ph+mb)+'"/>';
    });
    el.innerHTML=s+'</svg>';
    q('rz-lgd').innerHTML=(both?'<span><i style="background:var(--blue)"></i>Feisen</span><span><i style="background:var(--red)"></i>FC</span>'+(RZ.vista==='curvas'?'<span><i class="l"></i>Total</span>':''):'<span><i style="background:'+cF+'"></i>'+CO_LBL[CO]+'</span>')+(g.avg?'<span><i class="d"></i>Promedio '+g.avgL+' '+mM(g.avg)+'</span>':'')+(pm?'<span><i class="'+(RZ.vista==='curvas'?'d':'p')+'"></i>Proyección '+NOM[moOf(pm)].toLowerCase()+'</span>':'');
  }
  // Interacción: periodo, barras/curvas, tocar un mes, ver todos, tooltip
  q('rz-per').onchange=function(){var v=this.value;RZ.todos=false;if(v[0]==='y'){RZ.tipo='y';RZ.y=+v.slice(2)}else{RZ.tipo='m';RZ.m=+v.slice(2);RZ.elegido=RZ.m!==LAST}rRender()};
  document.querySelectorAll('[data-rzv]').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.rzv===RZ.vista?'true':'false');b.onclick=function(){RZ.vista=b.dataset.rzv;store.set('ventas-rz-vista',RZ.vista);document.querySelectorAll('[data-rzv]').forEach(function(x){x.setAttribute('aria-pressed',x===b?'true':'false')});rzChart()}});
  q('rz-mas').onclick=function(){RZ.todos=!RZ.todos;rRender()};
  var rzTip=q('rz-tip'),grafEl=q('rz-graf');
  grafEl.addEventListener('mousemove',function(e){var t=e.target.closest('[data-tip]');if(!t){rzTip.hidden=true;return}rzTip.innerHTML=t.dataset.tip;rzTip.hidden=false;var x=e.clientX+14,yy=e.clientY+14,w=rzTip.offsetWidth,h=rzTip.offsetHeight;if(x+w>innerWidth-8)x=e.clientX-w-14;if(yy+h>innerHeight-8)yy=e.clientY-h-14;rzTip.style.left=x+'px';rzTip.style.top=yy+'px'});
  grafEl.addEventListener('mouseleave',function(){rzTip.hidden=true});
  grafEl.addEventListener('click',function(e){var t=e.target.closest('[data-m]');if(!t)return;rzTip.hidden=true;RZ.tipo='m';RZ.m=+t.dataset.m;RZ.elegido=RZ.m!==LAST;RZ.todos=false;rRender()});
  function rMM(){rzChart()}
  var t2;alRedimensionar(function(){clearTimeout(t2);t2=setTimeout(rMM,120)});
  tabs.resumen.addEventListener('click',function(){setTimeout(rMM,30)});
  tabs.analisis.addEventListener('click',function(){setTimeout(render,30)});

  // ===== Empresa (compartido entre pestañas) =====
  function setCo(c){
    CO=c;store.set('ventas-co',c);
    document.querySelectorAll('[data-co]').forEach(function(b){b.setAttribute('aria-pressed',b.dataset.co===c?'true':'false')});
    loadSet();rRender();
  }
  document.querySelectorAll('[data-co]').forEach(function(b){b.onclick=function(){setCo(b.dataset.co)}});
  rebuildRows();
  var co0=store.get('ventas-co');setCo(co0==='fe'||co0==='fc'?co0:'all');

  var $=function(id){return document.getElementById(id)};
  function docId(co,ym){return (co?'fc':'feisen')+'-'+ym}
  function applySnap(snap){
    var next={};
    snap.docs.forEach(function(d){
      var x=d.data();if(!x||typeof x.mes!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(x.mes)||!Array.isArray(x.filas))return;
      var co=x.empresa==='fc'?1:(x.empresa==='feisen'?0:-1);if(co<0)return;
      var filas=[];x.filas.forEach(function(f){if(!f||typeof f!=='object')return;var v=Number(f.v),q=Number(f.q);if(!isFinite(v))return;filas.push({c:String(f.c||'Sin nombre').slice(0,200),p:String(f.p||SD).slice(0,200),v:v,q:isFinite(q)?q:0})});
      if(!filas.length)return;
      next[docId(co,x.mes)]={co:co,m:mOfYm(x.mes),ym:x.mes,filas:filas,total:filas.reduce(function(s,f){return s+f.v},0),archivo:typeof x.archivo==='string'?x.archivo:'',subido:typeof x.subido==='string'?x.subido:''};
    });
    UP=next;rebuildRows();loadSet();rRender();syncTxt();
  }
  // Actualizar desde Odoo: corre ya la misma actualización automática de cada 15 min (mes en curso de las dos empresas)
  var AUTO='Automático · Odoo',syncing=false;
  function syncTxt(){
    if(syncing||!opts.actualizarOdoo)return;
    var t=0;Object.keys(UP).forEach(function(k){var u=UP[k];if(u.archivo===AUTO){var d=Date.parse(u.subido);if(d>t)t=d}});
    var min=t?Math.max(0,Math.round((Date.now()-t)/60000)):-1;
    $('sync-st').className='muted sm';
    $('sync-st').textContent=min<0?'Se actualiza solo cada 15 min':(min<1?'Actualizado hace un momento':'Actualizado hace '+(min<60?min+' min':Math.floor(min/60)+' h'));
  }
  if(opts.actualizarOdoo){
    $('sync').hidden=false;
    var syncInt=setInterval(syncTxt,60000);limpiezas.push(function(){clearInterval(syncInt)});
    $('sync-btn').onclick=async function(){
      var btn=$('sync-btn');btn.disabled=true;syncing=true;$('sync-st').textContent='Consultando Odoo…';
      try{
        var res=await opts.actualizarOdoo(),fallas=res.filter(function(x){return x.error});
        syncing=false;if(opts.alGuardar)await opts.alGuardar();
        if(fallas.length){$('sync-st').className='sm sync-err';$('sync-st').textContent='No se pudo actualizar '+fallas.map(function(x){return x.empresa==='fc'?'FC':'Feisen'}).join(' ni ')+'. '+fallas[0].error}
      }catch(e){syncing=false;$('sync-st').className='sm sync-err';$('sync-st').textContent=(e&&e.message)||'No se pudo consultar Odoo.'}
      finally{syncing=false;btn.disabled=false}
    };
  }
  applySnap(opts.snapshot);

  return {
    actualizar:function(snapshot){applySnap(snapshot)},
    desmontar:function(){limpiezas.forEach(function(f){f()})}
  };
}
