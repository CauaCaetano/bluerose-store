(function(){
  var $=function(i){return document.getElementById(i)};
  var brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  function num(id){var s=String($(id).value).trim();if(s.indexOf(',')>=0)s=s.replace(/\./g,'').replace(',','.');else if(/^\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,'');var v=parseFloat(s);return isNaN(v)||v<0?0:v}
  function pct(id){var v=num(id);return v>100?100:v}
  function calc(){
    var n=num('f-n'),med=num('f-med'),atr=pct('f-atr'),nun=pct('f-nun'),ven=num('f-ven');
    var total=n*med, atrasado=total*atr/100, risco=total*nun/100;
    return {total:total,atrasado:atrasado,risco:risco,parteVenda:ven>0?total/ven*100:null,riscoVenda:ven>0?risco/ven*100:null,ven:ven};
  }
  function fmtPct(x){return x.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'}
  function render(){
    var r=calc();
    $('o-total').textContent=brl.format(r.total);
    $('o-atr').textContent=brl.format(r.atrasado);
    $('o-risco').textContent=brl.format(r.risco);
    $('o-pv').textContent=r.parteVenda===null?'preencha as vendas do mês':fmtPct(r.parteVenda)+' das vendas do mês';
    $('o-rv').textContent=r.riscoVenda===null?'preencha as vendas do mês':fmtPct(r.riscoVenda)+' das vendas do mês';
    window.__fiadoCalc=r;
  }
  var f=$('calc-form');
  f.addEventListener('input',render);
  f.addEventListener('submit',function(e){e.preventDefault();render()});
  $('f-ex').addEventListener('click',function(){
    $('f-n').value=40;$('f-med').value=120;$('f-atr').value=30;$('f-nun').value=10;$('f-ven').value=30000;render();
  });
  render();
})();
