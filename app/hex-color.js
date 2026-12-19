(function(root){
  if(root.EcalyptosHex)return;
  function normalize(value){
    const digits=String(value??'').trim().replace(/^#/,'').toUpperCase();
    if(!/^(?:[0-9A-F]{3}|[0-9A-F]{6})$/.test(digits))return null;
    return '#'+(digits.length===3?digits.replace(/./g,'$&$&'):digits);
  }
  function bind(picker){
    const label=picker.parentElement;
    const row=document.createElement('span'),hex=document.createElement('input');
    row.className='hex-pair';
    label.replaceWith(row);row.append(label,hex);
    hex.type='text';hex.className='hex-code';hex.autocomplete='off';hex.spellcheck=false;
    hex.placeholder='#073A76';hex.setAttribute('aria-label','Couleur HEX');
    hex.title='Couleur HEX · #073A76 ou 073A76';
    hex.required=true;
    function sync(){
      hex.value=picker.value.toUpperCase();hex.setCustomValidity('');hex.removeAttribute('aria-invalid');
    }
    function update(){
      const code=normalize(hex.value);
      hex.setCustomValidity(code?'':'Saisissez 3 ou 6 chiffres hexadécimaux, par exemple #073A76.');
      hex.setAttribute('aria-invalid',String(!code));
      if(code&&picker.value.toUpperCase()!==code){
        picker.value=code;
        editing=true;
        try{picker.dispatchEvent(new Event('input',{bubbles:true}));}finally{editing=false;}
      }
    }
    let editing=false;
    picker.addEventListener('input',()=>{if(!editing)sync();});
    picker.addEventListener('change',sync);
    hex.addEventListener('input',update);
    hex.addEventListener('blur',()=>{if(normalize(hex.value))sync();});
    hex.addEventListener('focus',()=>hex.select());
    sync();
    return {hex,sync};
  }
  root.EcalyptosHex={normalize,bind};
  const picker=root.document?.getElementById('new-party-color');
  if(picker){
    const {hex,sync}=bind(picker);
    hex.id='new-party-hex';
    picker.closest('.party-composer-grid').querySelector('.hex-pair').classList.add('party-hex');
    root.document.getElementById('cancel-election-party').addEventListener('click',sync);
    root.document.getElementById('add-election-party').addEventListener('click',sync);
  }
})(globalThis);
