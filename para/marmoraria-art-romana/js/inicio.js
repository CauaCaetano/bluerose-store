import { guarda } from './comum.js';
document.getElementById('rapido').addEventListener('submit', e => {
  e.preventDefault();
  guarda.por('rapido', JSON.stringify(Object.fromEntries(new FormData(e.target))));
  location.href = 'orcamento/';
});
