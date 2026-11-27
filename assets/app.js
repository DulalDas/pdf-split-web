(function(){
'use strict';
var $=function(i){return document.getElementById(i)};
var pdfBytes=null,total=0,baseName='document';
function show(el,text,cls){el.hidden=false;el.className='msg'+(cls?' '+cls:'');el.textContent=text}
function clean(n){n=String(n).replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').replace(/\s+/g,' ').trim().replace(/^\.+/,'');return n.slice(0,120)||'part'}
function parseCsvFirstCol(t){
  var out=[],row='',q=false,i,c;t=t.replace(/^\ufeff/,'');
  var lines=[];var cur='';
  for(i=0;i<t.length;i++){c=t[i];if(c==='"'){cur+='"';if(q&&t[i+1]==='"'){cur+='"';i++}else q=!q}else if((c==='\n'||c==='\r')&&!q){if(c==='\r'&&t[i+1]==='\n')i++;lines.push(cur);cur=''}else cur+=c}
  if(cur!=='')lines.push(cur);
  lines.forEach(function(l){var f='',inq=false,j,ch;for(j=0;j<l.length;j++){ch=l[j];if(ch==='"'){if(inq&&l[j+1]==='"'){f+='"';j++}else inq=!inq}else if((ch===','||ch===';'||ch==='\t')&&!inq)break;else f+=ch}if(f.trim())out.push(f.trim())});
  if(out.length>1&&/^(file ?names?|names?|title|file|filename)$/i.test(out[0]))out.shift();
  return out;
}
function plan(){
  var size=Math.max(1,parseInt($('size').value,10)||1),parts=total?Math.ceil(total/size):0;
  var list=$('names').value.split(/\r?\n/).map(function(s){return s.trim()}).filter(Boolean);
  var prefix=clean($('prefix').value||'part'),used={},res=[];
  for(var i=0;i<parts;i++){
    var nm=list[i]?clean(list[i]):prefix+'-'+String(i+1).padStart(String(parts).length,'0');
    nm=nm.replace(/\.pdf$/i,'');var base=nm,k=2;while(used[nm.toLowerCase()])nm=base+'-'+(k++);used[nm.toLowerCase()]=1;
    var from=i*size+1,to=Math.min(total,(i+1)*size);res.push({name:nm+'.pdf',from:from,to:to});
  }
  return {parts:res,extra:Math.max(0,list.length-parts),list:list.length};
}
function refresh(){
  if(!total)return;var p=plan();
  var t=p.parts.length+' file'+(p.parts.length===1?'':'s')+' from '+total+' pages.';
  if(p.list&&p.list<p.parts.length)t+=' Your list has '+p.list+' names, the rest are numbered.';
  if(p.extra)t+=' '+p.extra+' extra name'+(p.extra===1?'':'s')+' in your list will be ignored.';
  $('plan').textContent=t;
  var tb=$('rows');tb.textContent='';
  p.parts.slice(0,200).forEach(function(r,i){var tr=document.createElement('tr');[i+1,r.name,r.from===r.to?'p.'+r.from:'p.'+r.from+'-'+r.to].forEach(function(v){var td=document.createElement('td');td.textContent=v;tr.appendChild(td)});tb.appendChild(tr)});
  $('preview').hidden=false;
}
function presets(){
  var box=$('presets');box.textContent='';
  [1,2,5,10].forEach(function(n){var b=document.createElement('button');b.type='button';b.className='pill';b.textContent=n+' page'+(n>1?'s':'')+' each';b.onclick=function(){$('size').value=n;refresh()};box.appendChild(b)});
}
async function load(f){
  if(!f)return;
  if(f.size>400*1024*1024){show($('info'),'This file is very large (over 400 MB). Your browser may run out of memory.','err')}
  try{
    var buf=await f.arrayBuffer();
    var doc=await PDFLib.PDFDocument.load(buf,{ignoreEncryption:false});
    pdfBytes=buf;total=doc.getPageCount();baseName=f.name.replace(/\.pdf$/i,'');
    show($('info'),f.name+': '+total+' page'+(total===1?'':'s')+', '+(f.size/1048576<0.01?"<0.01":(f.size/1048576).toFixed(2))+' MB','ok');
    $('prefix').value=clean(baseName);$('step2').hidden=false;presets();refresh();
  }catch(e){
    pdfBytes=null;total=0;$('step2').hidden=true;$('preview').hidden=true;
    var m=/encrypt/i.test(e&&e.message)?'This PDF is password protected. Remove the password first, then try again.':'Could not read this PDF. It may be damaged.';
    show($('info'),m,'err');
  }
}
async function split(){
  if(!pdfBytes)return;var p=plan(),btn=$('go');btn.disabled=true;
  try{
    var src=await PDFLib.PDFDocument.load(pdfBytes),zip=new JSZip();
    for(var i=0;i<p.parts.length;i++){
      var r=p.parts[i],d=await PDFLib.PDFDocument.create(),idx=[];
      for(var k=r.from-1;k<r.to;k++)idx.push(k);
      var pages=await d.copyPages(src,idx);pages.forEach(function(pg){d.addPage(pg)});
      zip.file(r.name,await d.save());
      show($('status'),'Working: '+(i+1)+' of '+p.parts.length);
      await new Promise(function(res){setTimeout(res,0)});
    }
    var blob=await zip.generateAsync({type:'blob'});
    var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=clean(baseName)+'-split.zip';document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(a.href)},4000);
    show($('status'),'Done. '+p.parts.length+' files saved in '+a.download,'ok');
  }catch(e){show($('status'),'Something went wrong while splitting. Try a smaller file.','err')}
  btn.disabled=false;
}
var drop=$('drop'),file=$('file');
drop.onclick=function(){file.click()};
drop.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();file.click()}};
['dragenter','dragover'].forEach(function(ev){drop.addEventListener(ev,function(e){e.preventDefault();drop.classList.add('over')})});
['dragleave','drop'].forEach(function(ev){drop.addEventListener(ev,function(e){e.preventDefault();drop.classList.remove('over')})});
drop.addEventListener('drop',function(e){load(e.dataTransfer.files[0])});
file.onchange=function(){load(file.files[0])};
$('csvbtn').onclick=function(){$('csv').click()};
$('csv').onchange=function(){var f=$('csv').files[0];if(!f)return;f.text().then(function(t){$('names').value=parseCsvFirstCol(t).join('\n');refresh()})};
['size','prefix','names'].forEach(function(i){$(i).addEventListener('input',refresh)});
$('go').onclick=split;
window.__pdfSplit={parseCsvFirstCol:parseCsvFirstCol,clean:clean};
})();
