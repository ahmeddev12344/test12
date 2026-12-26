(()=>{
'use strict';
window.Sahl = window.Sahl || {};

/* توليد صورة تجريبية تحتوي على بطاقة وطنية افتراضية (وجه + ظهر مع سطور MRZ) مائلة على خلفية مكتب */
function createDemoCanvas() {
  const c = document.createElement('canvas');
  c.width = 1400;
  c.height = 1280;
  const ctx = c.getContext('2d');

  // Desk textured background
  const grad = ctx.createLinearGradient(0, 0, 1400, 1280);
  grad.addColorStop(0, '#CBD5D0');
  grad.addColorStop(1, '#B4C2BB');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);

  function drawRoundedCard(cx, cy, angleDeg, isBack) {
    const w = 780, h = 492;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((angleDeg * Math.PI) / 180);

    // Shadow
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 12;

    ctx.fillStyle = '#F7FAF8';
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 24);
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#9BB8AA';
    ctx.stroke();

    // Header band
    ctx.fillStyle = '#0D6E52';
    ctx.beginPath();
    ctx.roundRect(-w / 2 + 14, -h / 2 + 14, w - 28, 72, 14);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px Tahoma, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isBack ? 'بطاقة تعريفية نموذجية — الظهر' : 'بطاقة تعريفية نموذجية — الوجه', 0, -h / 2 + 58);

    if (!isBack) {
      // Portrait box
      ctx.fillStyle = '#DDE9E3';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 210, -h / 2 + 115, 165, 210, 14);
      ctx.fill();
      ctx.fillStyle = '#6E8178';
      ctx.beginPath();
      ctx.arc(w / 2 - 127, -h / 2 + 190, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w / 2 - 127, -h / 2 + 295, 62, Math.PI, 0);
      ctx.fill();

      // Mock text lines
      ctx.fillStyle = '#1E3A30';
      ctx.textAlign = 'right';
      ctx.font = 'bold 26px Tahoma, Arial, sans-serif';
      ctx.fillText('الاسم: نموذج تجريبي للاختبار', w / 2 - 245, -h / 2 + 150);
      ctx.font = '22px Tahoma, Arial, sans-serif';
      ctx.fillStyle = '#40564D';
      ctx.fillText('الرقم: 199508142310', w / 2 - 245, -h / 2 + 205);
      ctx.fillText('التاريخ: 2026 / 12 / 24', w / 2 - 245, -h / 2 + 255);
      ctx.fillText('الحالة: مستمسك نموذجي صالح للطباعة', w / 2 - 245, -h / 2 + 305);

      // Chip icon
      ctx.fillStyle = '#D4AF37';
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 44, h / 2 - 110, 84, 62, 10);
      ctx.fill();
    } else {
      // Back side info + dark MRZ lines for auto-detection!
      ctx.fillStyle = '#40564D';
      ctx.textAlign = 'right';
      ctx.font = '22px Tahoma, Arial, sans-serif';
      ctx.fillText('جهة الإصدار: نموذج اختبار نظام سهل', w / 2 - 42, -h / 2 + 145);
      ctx.fillText('العنوان: بغداد — المنصور — محلة 609', w / 2 - 42, -h / 2 + 190);

      // Simulated MRZ lines at bottom (triggers findMRZ!)
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 26px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('IDIRQ199508142310<<<<<<<<<<<<<<<', 0, h / 2 - 120);
      ctx.fillText('9508144M3201018IRQ<<<<<<<<<<<6', 0, h / 2 - 80);
      ctx.fillText('SAHL<<DEMO<<CARD<<SAMPLE<<<<<<', 0, h / 2 - 40);
    }

    ctx.restore();
  }

  drawRoundedCard(700, 340, -3.5, false);
  drawRoundedCard(700, 940, 2.8, true);
  return c;
}

window.Sahl.demo = { createDemoCanvas };
})();
