// تصغير إطار الهاتف باش يدخل فالشاشة بلا ما نبدلو المقاس المنطقي (390×844)
(function () {
  'use strict';
  function fit() {
    var phone = document.querySelector('.phone');
    if (!phone) return;
    var avail = window.innerHeight - 130;
    phone.style.zoom = Math.min(1, avail / 844);
  }
  window.addEventListener('resize', fit);
  fit();
})();
