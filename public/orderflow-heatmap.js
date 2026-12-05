(function(){
  var n = 5;
  var parts = [];
  function next(i){
    if (i >= n) {
      var b64 = parts.join('');
      var bin = atob(b64);
      var u8 = new Uint8Array(bin.length);
      for (var j = 0; j < bin.length; j++) u8[j] = bin.charCodeAt(j);
      var txt = new TextDecoder('utf-8').decode(u8);
      (0, eval)(txt);
      return;
    }
    fetch('/orderflow-heatmap.parts/part' + i + '.b64').then(function(r){ return r.text(); }).then(function(t){
      parts.push(t.trim());
      next(i+1);
    }).catch(function(e){ console.error('orderflow-heatmap part load', e); });
  }
  next(0);
})();
