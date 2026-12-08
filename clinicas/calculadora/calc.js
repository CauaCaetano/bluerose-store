(function(){
  var ids=['contatos','fora','aval','proc','ticket'];
  var el={};ids.forEach(function(i){el[i]=document.getElementById(i)});
  var out=document.getElementById('resultado'),vazio=document.getElementById('vazio');
  function num(v){v=String(v||'').trim().replace(/\./g,'').replace(',','.');var n=parseFloat(v);return isFinite(n)?n:null}
  function int(n){return Math.round(n).toLocaleString('pt-BR')}
  function brl(n){return 'R$ '+Math.round(n).toLocaleString('pt-BR')}
  function calc(c,f,a,p,t){
    var perdidos=c*f/100;
    var avaliacoes=perdidos*a/100;
    var procedimentos=avaliacoes*p/100;
    return {perdidos:perdidos,avaliacoes:avaliacoes,procedimentos:procedimentos,faturamento:procedimentos*t};
  }
  window.calcPerda=calc;
  function render(){
    var v=ids.map(function(i){return num(el[i].value)});
    if(v.some(function(x){return x===null||x<0})||v[1]>100||v[2]>100||v[3]>100){
      out.hidden=true;vazio.hidden=false;return;
    }
    var r=calc(v[0],v[1],v[2],v[3],v[4]);
    document.getElementById('r-perdidos').textContent=int(r.perdidos);
    document.getElementById('r-aval').textContent=int(r.avaliacoes);
    document.getElementById('r-proc').textContent=int(r.procedimentos);
    document.getElementById('r-fat').textContent=brl(r.faturamento);
    document.getElementById('r-ano').textContent=brl(r.faturamento*12);
    out.hidden=false;vazio.hidden=true;
  }
  ids.forEach(function(i){el[i].addEventListener('input',render)});
  document.getElementById('exemplo').addEventListener('click',function(){
    var ex={contatos:'200',fora:'30',aval:'25',proc:'40',ticket:'800'};
    ids.forEach(function(i){el[i].value=ex[i]});render();
  });
  document.getElementById('limpar').addEventListener('click',function(){
    ids.forEach(function(i){el[i].value=''});render();el.contatos.focus();
  });
})();
